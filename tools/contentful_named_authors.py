"""Add a "Named authors" field to the Publication content type (GitHub issue #84), like "Named speakers"
on events: for authors who don't have a People profile. The site shows these names after the linked
Author(s) on the publication page and includes them in the Outputs and Press author filter.

    set -a; source ~/.lf-contentful.env; set +a
    TARGET_ENV=staging python3 -I tools/contentful_named_authors.py           # dry run
    TARGET_ENV=staging python3 -I tools/contentful_named_authors.py --apply   # add the field

Safe to re-run: it does nothing once the field and its help text are there.
"""
import json, os, sys, time, urllib.request, urllib.error

APPLY = '--apply' in sys.argv
ENV = os.environ.get('TARGET_ENV') or sys.exit('Set TARGET_ENV to staging or master')
TOKEN, SPACE = os.environ['CONTENTFUL_MANAGEMENT_TOKEN'], os.environ['CONTENTFUL_SPACE_ID']
BASE = f'https://api.contentful.com/spaces/{SPACE}/environments/{ENV}'

FIELD = {'id': 'namedAuthors', 'name': 'Named authors', 'type': 'Text', 'localized': False, 'required': False,
         'validations': [], 'disabled': False, 'omitted': False}
HELP = ('Names of authors who don\'t have a profile in People, separated by commas, e.g. "Jane Doe, John Smith". '
        'Authors with a profile go in Author(s); both are shown on the page, linked authors first.')


def call(method, path, body=None, version=None):
    headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/vnd.contentful.management.v1+json'}
    if version is not None:
        headers['X-Contentful-Version'] = str(version)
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


changes = []
ct = call('GET', '/content_types/product')
if not any(f['id'] == FIELD['id'] for f in ct['fields']):
    changes.append('add the Named authors field after Author(s)')
    if APPLY:
        fields = ct['fields']
        at = next((i + 1 for i, f in enumerate(fields) if f['id'] == 'authors'), len(fields))
        fields.insert(at, FIELD)
        body = {k: ct[k] for k in ('name', 'description', 'displayField') if k in ct}
        body['fields'] = fields
        ct = call('PUT', '/content_types/product', body, ct['sys']['version'])
        ct = call('PUT', '/content_types/product/published', None, ct['sys']['version'])

ei = call('GET', '/content_types/product/editor_interface')
control = next((c for c in ei['controls'] if c['fieldId'] == FIELD['id']), None)
if not control or control.get('settings', {}).get('helpText') != HELP or control.get('widgetId') != 'markdown':
    changes.append('set the Named authors editor and help text')
    if APPLY:
        controls = [c for c in ei['controls'] if c['fieldId'] != FIELD['id']]
        controls.append({'fieldId': FIELD['id'], 'widgetId': 'markdown', 'widgetNamespace': 'builtin',
                         'settings': {'helpText': HELP}})
        call('PUT', '/content_types/product/editor_interface', {'controls': controls}, ei['sys']['version'])

print(f"{ENV}: {'done' if APPLY else 'would'}: {', '.join(changes) if changes else 'nothing to change'}")
