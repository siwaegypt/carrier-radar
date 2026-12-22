"""Measure what the dashboard's queries actually cost in rows read, with their plans.

Runs the exact SQL the Worker sends, one statement at a time, and prints Cloudflare's own
meta.rows_read for each so a cost is measured rather than assumed.
"""
import json
import os
import urllib.error
import urllib.request

TOKEN = os.environ['CF_TOKEN']
ACCOUNT = os.environ['CF_ACCOUNT']
DB = os.environ['CF_D1']
URL = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DB}/query'


def d1(sql, params=None):
    body = {'sql': sql}
    if params:
        body['params'] = params
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), method='POST',
                                 headers={'Authorization': f'Bearer {TOKEN}',
                                          'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            out = json.load(r)
    except urllib.error.HTTPError as e:
        return {'error': e.read().decode()[:300]}
    res = (out.get('result') or [{}])[0]
    return {'rows_read': (res.get('meta') or {}).get('rows_read'),
            'rows_written': (res.get('meta') or {}).get('rows_written'),
            'results': res.get('results'), 'success': out.get('success')}


print('== indexes and counts')
print(json.dumps(d1("SELECT name, tbl_name FROM sqlite_master WHERE type='index'")['results']))
print(json.dumps(d1('SELECT (SELECT COUNT(*) FROM carriers) c, (SELECT COUNT(*) FROM domains) d, '
                    '(SELECT COUNT(*) FROM name_dupes) n, (SELECT COUNT(*) FROM sites) s')['results']))

COLS = ("c.dot, c.legal_name, c.dba_name, c.city, c.state, c.zip, c.phone, c.cell, c.email, "
        "c.email_kind, c.add_date, c.power_units, c.drivers, s.domain, s.indexability, "
        "s.index_reason, s.words, s.sitemap_urls, s.found_by, s.socials")
PAGE = (f"SELECT {COLS} FROM carriers c LEFT JOIN sites s ON s.dot = c.dot "
        "ORDER BY c.add_date DESC, c.dot DESC LIMIT 51")

print('== page query')
print(json.dumps({k: v for k, v in d1(PAGE).items() if k != 'results'}))
print('plan:', json.dumps(d1('EXPLAIN QUERY PLAN ' + PAGE)['results']))

dots = [r['dot'] for r in (d1('SELECT dot FROM carriers ORDER BY add_date DESC LIMIT 50')['results'] or [])]
marks = ','.join('?' * len(dots))
print('== domains IN (50)')
print(json.dumps({k: v for k, v in d1(f'SELECT dot, domain, kind, rdap FROM domains WHERE dot IN ({marks})', dots).items() if k != 'results'}))
print('plan:', json.dumps(d1(f'EXPLAIN QUERY PLAN SELECT dot, domain, kind, rdap FROM domains WHERE dot IN ({marks})', dots)['results']))

print('== dupes IN (50)')
print(json.dumps({k: v for k, v in d1(f'SELECT dot, other_name, other_city, other_state FROM name_dupes WHERE dot IN ({marks})', dots).items() if k != 'results'}))

print('== summary query')
SUM = """SELECT
  (SELECT COUNT(*) FROM carriers) AS carriers,
  (SELECT COUNT(*) FROM sites WHERE domain IS NOT NULL) AS with_site,
  (SELECT COUNT(*) FROM carriers WHERE email_kind = 'free') AS free_email,
  (SELECT COUNT(DISTINCT dot) FROM domains WHERE rdap = 'available') AS available_domains,
  (SELECT COUNT(DISTINCT dot) FROM name_dupes) AS with_dupes,
  (SELECT COUNT(*) FROM sites WHERE indexability = 'blocked') AS blocked,
  (SELECT COUNT(*) FROM sites WHERE socials IS NOT NULL AND socials <> '') AS with_socials,
  (SELECT group_concat(DISTINCT state) FROM carriers) AS states"""
print(json.dumps({k: v for k, v in d1(SUM).items() if k != 'results'}))

print('== the compact checked-domains field (2026-12-22 change)')
print(json.dumps(d1("SELECT COUNT(*) AS with_field, MAX(length(domains_checked)) AS longest "
                    "FROM carriers WHERE domains_checked IS NOT NULL AND domains_checked <> ''")['results']))
print(json.dumps(d1("SELECT dot, substr(domains_checked, 1, 160) AS checked, enriched_at "
                    "FROM carriers WHERE domains_checked <> '' ORDER BY enriched_at DESC LIMIT 3")['results']))
print(json.dumps(d1("SELECT rdap, COUNT(*) AS n FROM domains GROUP BY rdap")['results']))

print('== the available-domain count, both storage shapes (2026-12-22 change)')
print(json.dumps(d1("SELECT COUNT(*) AS available_domains FROM ("
                    "SELECT dot FROM domains WHERE rdap = 'available' UNION "
                    "SELECT dot FROM carriers WHERE domains_checked LIKE '%:available%')")['results']))
print(json.dumps(d1("SELECT COUNT(DISTINCT dot) AS from_rows_only FROM domains WHERE rdap = 'available'")['results']))
print(json.dumps(d1("SELECT COUNT(*) AS from_field_only FROM carriers WHERE domains_checked LIKE '%:available%'")['results']))
