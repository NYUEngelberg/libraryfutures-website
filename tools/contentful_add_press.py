"""Add press items to Contentful as "In the News" blog post (news) entries, which link out to the article
from the Outputs and Press page.

Input: a JSON file holding the rows of the "Press" tab of the Library Futures - Blog Posts sheet, header row
first (columns: Add to site?, Status, Date, Outlet, Headline, URL, Format, Staff named, Topic 1-3, Summary, Notes).
Only rows whose "Add to site?" is Yes are added.

    set -a; source ~/.lf-contentful.env; set +a
    TARGET_ENV=staging python3 -I tools/contentful_add_press.py press_rows.json           # dry run
    TARGET_ENV=staging python3 -I tools/contentful_add_press.py press_rows.json --apply   # create and publish

Safe to re-run: a row whose article URL is already on an entry is skipped, so new rows can be added to the
sheet later and the script run again (on staging or master). Editors can also add press by hand in
Contentful: a Blog post with Publication type "In the News", the outlet in Publication and the link in
External URL.
"""
import json, os, re, sys, time, unicodedata, urllib.request, urllib.error

APPLY = '--apply' in sys.argv
ENV = os.environ.get('TARGET_ENV') or sys.exit('Set TARGET_ENV to staging or master')
TOKEN, SPACE = os.environ['CONTENTFUL_MANAGEMENT_TOKEN'], os.environ['CONTENTFUL_SPACE_ID']
BASE = f'https://api.contentful.com/spaces/{SPACE}/environments/{ENV}'


def call(method, path, body=None, version=None, content_type=None):
    headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/vnd.contentful.management.v1+json'}
    if version is not None:
        headers['X-Contentful-Version'] = str(version)
    if content_type:
        headers['X-Contentful-Content-Type'] = content_type
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers, method=method)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError(f'{method} {path}: {e.code} {e.read()[:300]!r}')
    raise RuntimeError(f'{method} {path}: gave up after retries')


def slugify(text):
    t = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')[:70].rstrip('-')


def norm_url(url):
    return url.strip().rstrip('/').replace('http://', 'https://')


rows = json.load(open(sys.argv[1]))
head = [h.strip().lower() for h in rows[0]]
col = {name: head.index(name) for name in head}
def cell(row, name):
    i = col.get(name)
    return str(row[i]).strip() if i is not None and i < len(row) and row[i] is not None else ''

ct = call('GET', '/content_types/news')
tag_field = next(f for f in ct['fields'] if f['id'] == 'tag')
allowed = next(v['in'] for v in tag_field['items']['validations'] if 'in' in v)
max_topics = next((v['size']['max'] for v in tag_field.get('validations', []) if 'size' in v), 3)

existing = call('GET', '/entries?content_type=news&limit=1000')['items']
have_urls = {norm_url((e.get('fields', {}).get('externalUrl') or {}).get('en-US', '')) for e in existing}
have_slugs = {(e.get('fields', {}).get('prettyUrl') or {}).get('en-US', '') for e in existing}

added, skipped, problems = [], [], []
for row in rows[1:]:
    if cell(row, 'add to site?').lower() != 'yes':
        continue
    title, outlet, url, date = cell(row, 'headline'), cell(row, 'outlet'), cell(row, 'url'), cell(row, 'date')
    if not (title and outlet and re.match(r'^https?://\S+$', url)):
        problems.append(f'{title or url or "(blank row)"}: needs a headline, outlet and full https:// link')
        continue
    if date and not re.match(r'^\d{4}-\d{2}-\d{2}$', date):
        problems.append(f'{title}: date "{date}" is not YYYY-MM-DD')
        continue
    if norm_url(url) in have_urls:
        skipped.append(title)
        continue
    topics = [t for t in (cell(row, 'topic 1'), cell(row, 'topic 2'), cell(row, 'topic 3')) if t]
    unknown = [t for t in topics if t not in allowed]
    if unknown:
        problems.append(f'{title}: unknown topic {unknown}')
        continue
    slug = 'press-' + slugify(f'{outlet} {title}')
    while slug in have_slugs:
        slug += '-2'
    fields = {
        'title': {'en-US': title},
        'prettyUrl': {'en-US': slug},
        'publicationType': {'en-US': 'In the News'},
        'publication': {'en-US': outlet},
        'externalUrl': {'en-US': url},
    }
    if cell(row, 'summary'):
        fields['shortDescription'] = {'en-US': cell(row, 'summary')[:255]}
    if date:
        fields['publicationDate'] = {'en-US': date}
    if topics:
        fields['tag'] = {'en-US': topics[:max_topics]}
    if APPLY:
        entry = call('POST', '/entries', {'fields': fields}, content_type='news')
        call('PUT', f"/entries/{entry['sys']['id']}/published", None, entry['sys']['version'])
        time.sleep(0.15)
    have_urls.add(norm_url(url))
    have_slugs.add(slug)
    added.append(f'{date or "no date"} | {outlet} | {title}')

print(f"{ENV}: {'added and published' if APPLY else 'would add'} {len(added)}, "
      f"already there {len(skipped)}, problems {len(problems)}")
for line in added:
    print('  +', line)
for line in problems:
    print('  !', line)
