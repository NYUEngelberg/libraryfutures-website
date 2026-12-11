"""Add "Press and News" (/press) to the header's "Publications and Projects" menu, right after
"Publications". Add more pages to NEW_ITEMS as (title, link).

    set -a; source ~/.lf-contentful.env; set +a
    TARGET_ENV=staging python3 -I tools/contentful_nav_lists.py           # dry run
    TARGET_ENV=staging python3 -I tools/contentful_nav_lists.py --apply   # make the changes

    TARGET_ENV=master python3 -I tools/contentful_nav_lists.py --apply --draft
        # saves the menu change without publishing it: the staging site (Preview API) shows it, the live
        # site doesn't. Run again without --draft at launch to publish it. Stops if the menu already has
        # someone else's unpublished edits, so they aren't published or mixed in.

Safe to re-run: menu items that already exist (same title and link) are reused, and nothing is added twice.
"""
import json, os, sys, time, urllib.request, urllib.error

APPLY = '--apply' in sys.argv
DRAFT = '--draft' in sys.argv
ENV = os.environ.get('TARGET_ENV') or sys.exit('Set TARGET_ENV to staging or master')
TOKEN, SPACE = os.environ['CONTENTFUL_MANAGEMENT_TOKEN'], os.environ['CONTENTFUL_SPACE_ID']
BASE = f'https://api.contentful.com/spaces/{SPACE}/environments/{ENV}'

PARENT = 'Publications and Projects'
AFTER = 'Publications'
NEW_ITEMS = [('Press and News', '/press')]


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
            if e.code == 429 or (e.code >= 500 and method == 'GET'):
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError(f'{method} {path}: {e.code} {e.read()[:300]!r}')
    raise RuntimeError(f'{method} {path}: gave up after retries')


def val(entry, field):
    return (entry['fields'].get(field) or {}).get('en-US')


entries = call('GET', '/entries?content_type=navigation&limit=1000')['items']
parents = [e for e in entries if val(e, 'title') == PARENT and val(e, 'children')]
if len(parents) != 1:
    sys.exit(f'Expected one "{PARENT}" menu, found {len(parents)}')
parent = parents[0]


def has_other_edits(entry):
    s = entry['sys']
    if not s.get('publishedVersion') or s['version'] == s['publishedVersion'] + 1:
        return False
    pub = call('GET', f"/public/entries?sys.id={s['id']}")['items']
    if not pub:
        return True
    ours = {k: v for k, v in entry['fields'].items() if k != 'children'}
    theirs = {k: v for k, v in pub[0]['fields'].items() if k != 'children'}
    published_ids = [c['sys']['id'] for c in (pub[0]['fields'].get('children') or {}).get('en-US', [])]
    ours_new = [c['sys']['id'] for c in (entry['fields'].get('children') or {}).get('en-US', [])
                if c['sys']['id'] not in published_ids]
    # Only our own items may differ from the published menu
    return ours != theirs or any(val(by_id.get(i, {'fields': {}}), 'title') not in [n for n, _ in NEW_ITEMS] for i in ours_new)

by_id = {e['sys']['id']: e for e in entries}
if has_other_edits(parent):
    sys.exit(f'"{PARENT}" has unpublished edits by someone else; publish or discard them in Contentful first')
children = list(val(parent, 'children'))
child_ids = [c['sys']['id'] for c in children]

changes = []
insert_at = next((i + 1 for i, cid in enumerate(child_ids) if val(by_id.get(cid, {'fields': {}}), 'title') == AFTER),
                 len(children))
for title, link in NEW_ITEMS:
    item = next((e for e in entries if val(e, 'title') == title and val(e, 'link') == link), None)
    if item and item['sys']['id'] in child_ids:
        # Already in the menu (e.g. saved earlier with --draft): only publish the item if it isn't yet
        if not item['sys'].get('publishedVersion'):
            changes.append(f'publish menu item "{title}"')
            if APPLY and not DRAFT:
                call('PUT', f"/entries/{item['sys']['id']}/published", None, item['sys']['version'])
        insert_at = child_ids.index(item['sys']['id']) + 1
        continue
    if not item:
        changes.append(f'create menu item "{title}" -> {link}')
        if APPLY:
            item = call('POST', '/entries', {'fields': {'title': {'en-US': title}, 'link': {'en-US': link}}},
                        content_type='navigation')
            if not DRAFT:
                item = call('PUT', f"/entries/{item['sys']['id']}/published", None, item['sys']['version'])
    elif not item['sys'].get('publishedVersion') and APPLY and not DRAFT:
        item = call('PUT', f"/entries/{item['sys']['id']}/published", None, item['sys']['version'])
    changes.append(f'add "{title}" to {PARENT}')
    if APPLY:
        children.insert(insert_at, {'sys': {'type': 'Link', 'linkType': 'Entry', 'id': item['sys']['id']}})
        child_ids.insert(insert_at, item['sys']['id'])
    insert_at += 1

if APPLY and any(c.startswith('add') for c in changes):
    fields = parent['fields']
    fields['children'] = {'en-US': children}
    updated = call('PUT', f"/entries/{parent['sys']['id']}", {'fields': fields}, parent['sys']['version'])
    if not DRAFT:
        call('PUT', f"/entries/{parent['sys']['id']}/published", None, updated['sys']['version'])
elif parent['sys'].get('publishedVersion') and parent['sys']['version'] > parent['sys']['publishedVersion'] + 1:
    # The menu change was saved earlier with --draft (has_other_edits() above confirmed it holds only our
    # items): publish it now
    changes.append(f'publish the saved change to {PARENT}')
    if APPLY and not DRAFT:
        call('PUT', f"/entries/{parent['sys']['id']}/published", None, parent['sys']['version'])

print(f"{ENV}{' (unpublished)' if DRAFT else ''}: {'done' if APPLY else 'would'}: {'; '.join(changes) if changes else 'nothing to change'}")
