"""Drop the write-side indexes that a composite already serves.

Measured on 2026-12-19 (tools/write_probe.py): one carriers row costs 7 written rows and one
domains row costs 5, because D1 counts index entries. Four of those indexes are dead weight:

  idx_domains_avail    (rdap)        covered by idx_domains_rdap_dot (rdap, dot)
  idx_carriers_add     (add_date)    covered by idx_carriers_add_dot (add_date, dot)
  idx_carriers_name    (legal_name)  nothing filters or sorts on legal_name
  idx_carriers_mail    (email_kind)  only the once-a-run summary count, which scans anyway

Idempotent: DROP INDEX IF EXISTS. Recreate any of them with one statement if a query needs it.
"""
import json
import os
import urllib.error
import urllib.request

TOKEN = os.environ['CF_TOKEN']
ACCOUNT = os.environ['CF_ACCOUNT']
DB = os.environ['CF_D1']
URL = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DB}/query'

DROP = ['idx_domains_avail', 'idx_carriers_add', 'idx_carriers_name', 'idx_carriers_mail']


def d1(sql):
    req = urllib.request.Request(
        URL, data=json.dumps({'sql': sql}).encode(), method='POST',
        headers={'Authorization': f'Bearer {TOKEN}', 'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    if not out.get('success'):
        raise RuntimeError(json.dumps(out.get('errors'))[:400])
    return (out.get('result') or [{}])[0]


COLUMNS = [('carriers', 'domains_checked', 'TEXT')]


def ensure_columns():
    """Add columns the feed now writes. Idempotent: a duplicate-column error means it is there."""
    for table, column, ctype in COLUMNS:
        try:
            d1(f'ALTER TABLE {table} ADD COLUMN {column} {ctype}')
            print(f'added {table}.{column}')
        except Exception as e:  # noqa: BLE001
            print(f'{table}.{column}: {str(e)[:120]}')


def main():
    ensure_columns()
    for name in DROP:
        res = d1(f'DROP INDEX IF EXISTS {name}')
        print(f'dropped {name}: meta={res.get("meta")}')
    left, _ = d1("SELECT name, tbl_name FROM sqlite_master WHERE type='index' ORDER BY tbl_name, name"), None
    for row in left.get('results') or []:
        print('index left:', row['tbl_name'], row['name'])


if __name__ == '__main__':
    main()
