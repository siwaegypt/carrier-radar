"""The complete list of available domains with their DOT numbers, from both storage shapes.

Since 2026-12-22 a new carrier keeps its checked candidates in one compact field
(carriers.domains_checked, "name:result;...") instead of one row per domain, so the available
list has two sources: domains rows written before the switch, and the field written after it.
This produces the whole list from both, so nothing is lost by the change.

Writes /tmp/available.csv and prints the counts and the time it took, including the rows read.
"""
import csv
import json
import os
import time
import urllib.request

TOKEN = os.environ['CF_TOKEN']
ACCOUNT = os.environ['CF_ACCOUNT']
DB = os.environ['CF_D1']
URL = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DB}/query'
READ = {'rows_read': 0, 'queries': 0}


def d1(sql):
    req = urllib.request.Request(
        URL, data=json.dumps({'sql': sql}).encode(), method='POST',
        headers={'Authorization': f'Bearer {TOKEN}', 'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    if not out.get('success'):
        raise RuntimeError(json.dumps(out.get('errors'))[:400])
    res = (out.get('result') or [{}])[0]
    meta = res.get('meta') or {}
    READ['queries'] += 1
    READ['rows_read'] += int(meta.get('rows_read') or 0)
    return res.get('results') or []


def main():
    t0 = time.time()
    out = []
    after = ''
    while True:
        part = d1("SELECT dot, domains_checked FROM carriers WHERE domains_checked <> '' "
                  f"AND dot > '{after}' ORDER BY dot LIMIT 1000")
        for row in part:
            for item in (row.get('domains_checked') or '').split(';'):
                i = item.rfind(':')
                if i > 0 and item[i + 1:] == 'available':
                    out.append((row['dot'], item[:i], 'field'))
        if len(part) < 1000:
            break
        after = part[-1]['dot']
    after = ''
    while True:
        part = d1("SELECT dot, domain FROM domains WHERE rdap = 'available' "
                  f"AND dot > '{after}' ORDER BY dot LIMIT 1000")
        out.extend((r['dot'], r['domain'], 'row') for r in part)
        if len(part) < 1000:
            break
        after = part[-1]['dot']
    seen = set()
    with open('/tmp/available.csv', 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['dot', 'domain', 'source'])
        for row in out:
            key = (row[0], row[1])
            if key in seen:
                continue
            seen.add(key)
            w.writerow(row)
    dots = len({r[0] for r in out})
    print(f'available rows {len(seen)} across {dots} DOT numbers')
    print(f'{READ["queries"]} queries, {READ["rows_read"]} rows read, {time.time() - t0:.1f}s')
    print('sample:', out[:3])


if __name__ == '__main__':
    main()
