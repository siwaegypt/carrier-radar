"""What one written row actually costs, measured against the live schema.

Cloudflare's D1 response carries meta.rows_written, which counts the rows a statement
changed, and index entries are part of that cost. Guessing that number is how a run
suddenly hits the daily write cap, so this measures it: for each table it re-inserts one
existing row with identical values (INSERT OR REPLACE ... SELECT * FROM itself), then a
60-row batch of the same shape, and prints the cost of each. Nothing changes value, and
every probe is idempotent, so the table is left exactly as it was found.
"""
import json
import os
import urllib.error
import urllib.request

TOKEN = os.environ['CF_TOKEN']
ACCOUNT = os.environ['CF_ACCOUNT']
DB = os.environ['CF_D1']
URL = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DB}/query'


def d1(sql):
    req = urllib.request.Request(
        URL, data=json.dumps({'sql': sql}).encode(), method='POST',
        headers={'Authorization': f'Bearer {TOKEN}', 'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    if not out.get('success'):
        raise RuntimeError(json.dumps(out.get('errors'))[:400])
    res = (out.get('result') or [{}])[0]
    return res.get('results') or [], (res.get('meta') or {})


def cost(label, sql):
    try:
        rows, meta = d1(sql)
    except Exception as e:  # noqa: BLE001
        print(f'{label:34s} FAILED {repr(e)[:120]}')
        return None
    w = int(meta.get('rows_written') or 0)
    r = int(meta.get('rows_read') or 0)
    print(f'{label:34s} rows_written={w:5d} rows_read={r:5d} changes={meta.get("changes")}')
    return w


def one(label, table, where):
    return cost(label, f'INSERT OR REPLACE INTO {table} SELECT * FROM {table} WHERE {where}')


def main():
    print('one row, re-inserted with identical values:')
    one('carriers x1', 'carriers', 'dot = (SELECT dot FROM carriers LIMIT 1)')
    one('sites x1', 'sites', 'dot = (SELECT dot FROM sites LIMIT 1)')
    one('domains x1', 'domains',
        'rowid = (SELECT rowid FROM domains LIMIT 1)')
    one('name_dupes x1', 'name_dupes', 'rowid = (SELECT rowid FROM name_dupes LIMIT 1)')
    one('site_problems x1', 'site_problems', 'rowid = (SELECT rowid FROM site_problems LIMIT 1)')
    one('summary x1', 'summary', 'id = 1')
    print('\nsame shape, 60 rows:')
    cost('domains x60', 'INSERT OR REPLACE INTO domains SELECT * FROM domains LIMIT 60')
    cost('name_dupes x60', 'INSERT OR REPLACE INTO name_dupes SELECT * FROM name_dupes LIMIT 60')
    cost('site_problems x60', 'INSERT OR REPLACE INTO site_problems SELECT * FROM site_problems LIMIT 60')
    cost('carriers x25', 'INSERT OR REPLACE INTO carriers SELECT * FROM carriers LIMIT 25')
    print('\nwhat the counters table costs to rebuild once:')
    cost('problem_counts delete', 'DELETE FROM problem_counts WHERE 0')
    rows, _ = d1('SELECT count(*) AS n FROM problem_counts')
    print('problem_counts rows:', (rows[0] or {}).get('n') if rows else '?')


if __name__ == '__main__':
    main()
