"""Harmless D1 write probe: create a scratch table, write one row, read it, drop it.

Run from GitHub Actions (CF_TOKEN / CF_ACCOUNT / CF_D1 come from repo secrets) so no
extra credential is needed anywhere else. Prints the raw Cloudflare response for each step
so a blocked write shows its own error rather than a guess.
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
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return {'ok': True, 'body': json.load(r)}
    except urllib.error.HTTPError as e:
        return {'ok': False, 'http': e.code, 'body': e.read().decode()[:1000]}
    except Exception as e:  # noqa: BLE001
        return {'ok': False, 'error': repr(e)[:400]}


STEPS = [
    ('create', 'CREATE TABLE IF NOT EXISTS _write_probe (id INTEGER PRIMARY KEY, at TEXT)'),
    ('insert', "INSERT OR REPLACE INTO _write_probe (id, at) VALUES (1, 'probe')"),
    ('read', 'SELECT * FROM _write_probe'),
    ('drop', 'DROP TABLE IF EXISTS _write_probe'),
]

blocked = 0
for name, sql in STEPS:
    out = d1(sql)
    body = out.get('body') or {}
    print(f'{name}: ok={out.get("ok")} http={out.get("http", 200)} '
          f'success={body.get("success")} errors={json.dumps(body.get("errors"))[:400]} '
          f'result={json.dumps(body.get("result"))[:300]}')
    if not out.get('ok') or body.get('success') is False:
        blocked += 1

print('WRITES_BLOCKED' if blocked else 'WRITES_OK')
