"""Write topics (the `tag` field) to blog posts and publications from tools/topics.json, keyed "news:<pretty-url>"
or "product:<pretty-url>", and republish them.

    set -a; source ~/.lf-contentful.env; set +a
    TARGET_ENV=master python3 -I tools/contentful_topics.py           # dry run
    TARGET_ENV=master python3 -I tools/contentful_topics.py --apply

Only touches entries that are published and have no unpublished edits, so nobody's draft is published by
accident; those are listed as skipped. Entries that already have these topics are left alone.
"""
import json, os, sys, time, urllib.request
APPLY = '--apply' in sys.argv
tok, space = os.environ['CONTENTFUL_MANAGEMENT_TOKEN'], os.environ['CONTENTFUL_SPACE_ID']
ENV = os.environ.get('TARGET_ENV') or sys.exit('Set TARGET_ENV to staging or master')
B = f'https://api.contentful.com/spaces/{space}/environments/{ENV}'
def req(method, path, body=None, version=None):
    h = {'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/vnd.contentful.management.v1+json'}
    if version is not None: h['X-Contentful-Version'] = str(version)
    r = urllib.request.Request(B + path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(r) as resp: return json.load(resp)
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500: time.sleep(2 ** attempt); continue
            raise RuntimeError(f'{method} {path}: {e.code} {e.read()[:300]}')
# Topics allow up to 3 on both blog posts and publications (master once allowed only 2 on publications)
for ct in ('news', 'product'):
    c = req('GET', f'/content_types/{ct}')
    tf = next(f for f in c['fields'] if f['id'] == 'tag')
    size = next((v for v in tf.get('validations', []) if 'size' in v), None)
    if size and size['size'].get('max', 3) < 3:
        print(f'{ct}: Topics allows {size["size"]["max"]}; {"raising" if APPLY else "would raise"} it to 3')
        if APPLY:
            size['size']['max'] = 3
            u = req('PUT', f'/content_types/{ct}', {k: c[k] for k in ('name', 'description', 'displayField', 'fields') if k in c}, c['sys']['version'])
            req('PUT', f'/content_types/{ct}/published', None, u['sys']['version'])

plan = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'topics.json'), encoding='utf-8'))
ent = {}
for ct in ('news', 'product'):
    for e in req('GET', f'/entries?content_type={ct}&limit=1000')['items']:
        k = f"{ct}:{(e['fields'].get('prettyUrl', {}).get('en-US') or '').strip('/')}"
        if k not in ent or (e['sys'].get('publishedVersion') and not ent[k]['sys'].get('publishedVersion')):
            ent[k] = e
# An entry whose saved draft is the same as its published version (e.g. left that way by an earlier failed
# run of this script) counts as having no unpublished edits.
def same_as_published(e):
    pub = req('GET', f"/public/entries?sys.id={e['sys']['id']}")['items']
    return bool(pub) and pub[0]['fields'] == e['fields']

done, same, skipped = [], [], []
for k, topics in plan.items():
    e = ent.get(k); s = e['sys'] if e else None
    if not e or not s.get('publishedVersion'): skipped.append((k, 'not found or never published')); continue
    if s['version'] > s['publishedVersion'] + 1 and not same_as_published(e): skipped.append((k, 'has unpublished edits')); continue
    if e['fields'].get('tag', {}).get('en-US') == topics: same.append(k); continue
    if not APPLY: done.append(k); continue
    orig = e['fields'].get('tag')
    e['fields']['tag'] = {'en-US': topics}
    u = req('PUT', f"/entries/{s['id']}", {'fields': e['fields']}, s['version'])
    try:
        req('PUT', f"/entries/{s['id']}/published", None, u['sys']['version'])
        done.append(k)
    except RuntimeError as err:
        # put the entry back to its published content so no half-written draft is left
        if orig is None: e['fields'].pop('tag', None)
        else: e['fields']['tag'] = orig
        req('PUT', f"/entries/{s['id']}", {'fields': e['fields']}, u['sys']['version'])
        skipped.append((k, s['id'], 'publish refused; draft put back to the published content: ' + str(err)[-220:]))
    time.sleep(0.15)
print(ENV, ('wrote and published' if APPLY else 'would write'), len(done), '| already set', len(same), '| skipped', len(skipped))
for s in skipped: print('  skipped:', *s)
