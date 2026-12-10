"""Set up the Contentful "Blog post" (news) fields used by the Outputs and Press page.

Run against staging first, then master when the page goes live:
    set -a; source ~/.lf-contentful.env; set +a
    TARGET_ENV=staging python3 -I tools/contentful_press_fields.py           # dry run: prints changes
    TARGET_ENV=staging python3 -I tools/contentful_press_fields.py --apply

What it changes (safe to re-run; it skips anything already set):
- Topics (`tag`): up to 3, shown as checkboxes of the Sort Terms instead of a free-text tag box.
- External URL: must start with http:// or https://.
- Help text on Publication type, Publication, External URL, Pretty URL and Topics, so editors
  know how to add a press item (an "In the News" entry that links out to the article).
Needs CONTENTFUL_MANAGEMENT_TOKEN and CONTENTFUL_SPACE_ID in the environment.
"""
import json, os, sys, urllib.request, urllib.error

APPLY = '--apply' in sys.argv
ENV = os.environ.get('TARGET_ENV') or sys.exit('Set TARGET_ENV to staging or master')
TOKEN, SPACE = os.environ['CONTENTFUL_MANAGEMENT_TOKEN'], os.environ['CONTENTFUL_SPACE_ID']
BASE = f'https://api.contentful.com/spaces/{SPACE}/environments/{ENV}'

MAX_TOPICS = 3
URL_PATTERN = r'^https?://\S+$'
HELP = {
    'publicationType': 'Choose "Announcement" for a Library Futures blog post. Choose "In the News" for press: '
                       'an outside article, podcast or interview about Library Futures or its staff. Press items '
                       'appear under Press on the Outputs and Press page and link straight to the External URL.',
    'publication': 'For "In the News" items, the outlet\'s name, e.g. Publishers Weekly. Shown on the Outputs and '
                   'Press page. Leave blank for announcements.',
    'externalUrl': 'For "In the News" items, the full link to the article, starting with https://. Leave blank for '
                   'announcements.',
    'prettyUrl': 'The page address for an announcement. "In the News" items still need one (any unique text, e.g. '
                 'press-outlet-headline), but no page is made for them: they link to the article instead.',
    'tag': f'Pick up to {MAX_TOPICS} topics. They are the filters on the Outputs and Press page.',
}

def call(method, path, body=None, version=None):
    headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/vnd.contentful.management.v1+json'}
    if version is not None:
        headers['X-Contentful-Version'] = str(version)
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as e:
        sys.exit(f'{method} {path} failed: {e.code} {e.read()[:400]!r}')

changes = []

# 1. Content type: topic limit and URL check
ct = call('GET', '/content_types/news')
fields = {f['id']: f for f in ct['fields']}
tag_rules = fields['tag'].setdefault('validations', [])
size = next((v for v in tag_rules if 'size' in v), None)
if not size or size['size'].get('max') != MAX_TOPICS:
    if size: size['size']['max'] = MAX_TOPICS
    else: tag_rules.append({'size': {'max': MAX_TOPICS}})
    changes.append(f'Topics: allow up to {MAX_TOPICS}')
url_rules = fields['externalUrl'].setdefault('validations', [])
if not any(v.get('regexp', {}).get('pattern') == URL_PATTERN for v in url_rules):
    url_rules[:] = [v for v in url_rules if 'regexp' not in v]
    url_rules.append({'regexp': {'pattern': URL_PATTERN}, 'message': 'Enter a full link starting with http:// or https://'})
    changes.append('External URL: must be a web link')
if APPLY and changes:
    updated = call('PUT', '/content_types/news', {k: ct[k] for k in ('name', 'description', 'displayField', 'fields') if k in ct},
                   ct['sys']['version'])
    call('PUT', '/content_types/news/published', None, updated['sys']['version'])

# 2. Editor: checkboxes for topics, help text
ei = call('GET', '/content_types/news/editor_interface')
for control in ei['controls']:
    fid = control['fieldId']
    if fid == 'tag' and control.get('widgetId') != 'checkbox':
        control.update(widgetNamespace='builtin', widgetId='checkbox')
        changes.append('Topics: show as checkboxes')
    if fid in HELP and control.get('settings', {}).get('helpText') != HELP[fid]:
        control.setdefault('settings', {})['helpText'] = HELP[fid]
        changes.append(f'Help text: {fid}')
if APPLY and any(c.startswith(('Topics: show', 'Help text')) for c in changes):
    call('PUT', '/content_types/news/editor_interface', {'controls': ei['controls']}, ei['sys']['version'])

print(f'{ENV}:', ('applied' if APPLY else 'would apply') if changes else 'already up to date')
for c in changes:
    print('  -', c)
