import json, os, urllib.request, sys, time

TOKEN = os.environ['CF_TOKEN']
ACC = os.environ['CF_ACCOUNT']
DB = os.environ['CF_D1']
BASE = f'https://api.cloudflare.com/client/v4/accounts/{ACC}/d1/database/{DB}/query'


def d1(sql):
    body = json.dumps({'sql': sql}).encode()
    req = urllib.request.Request(BASE, data=body, method='POST', headers={
        'Authorization': f'Bearer {TOKEN}', 'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    if not out.get('success'):
        raise SystemExit('D1 error: ' + json.dumps(out.get('errors'))[:600] + '\nSQL: ' + sql[:300])
    return out['result']


def q(v):
    if v is None:
        return 'NULL'
    s = str(v)
    return "'" + s.replace("'", "''") + "'"


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


root = '/downloads/carrier-radar'
rows = json.load(open(f'{root}/data/batch.json'))

# 1. schema
schema = open(f'{root}/schema.sql').read()
schema = '\n'.join(ln for ln in schema.splitlines() if not ln.strip().startswith('--'))
stmts = [s.strip() for s in schema.split(';') if s.strip()]
for s in stmts:
    d1(s)
print('schema statements applied:', len(stmts))

# 2. carriers
carriers = []
for r in rows:
    email = (r.get('email_address') or '').strip().lower()
    dom = email.split('@')[-1] if '@' in email else ''
    kind = r.get('email_kind') or ('none' if not dom else 'free')
    carriers.append('(' + ','.join([
        q(r.get('dot_number')), q(r.get('legal_name') or ''), q(r.get('dba_name') or ''),
        q(r.get('phy_city') or ''), q(r.get('phy_state') or ''), q(r.get('phy_zip') or ''),
        q(r.get('phone') or ''), q(r.get('cell_phone') or ''), q(email), q(kind), q(dom),
        q(r.get('add_date') or ''), q(r.get('power_units') or ''), q(r.get('total_drivers') or ''),
        q(r.get('status_code') or ''), q('2026-12-09T19:00:00Z'), q('2026-12-09T19:00:00Z'),
    ]) + ')')
for part in chunks(carriers, 20):
    d1('INSERT OR REPLACE INTO carriers (dot, legal_name, dba_name, city, state, zip, phone, cell, email, email_kind, email_domain, add_date, power_units, drivers, status_code, first_seen, updated_at) VALUES ' + ','.join(part))
print('carriers inserted:', len(carriers))

# 3. sites
sites = []
for r in rows:
    s = r.get('site')
    if not s:
        continue
    sites.append('(' + ','.join([
        q(r.get('dot_number')), q(s.get('domain')), q(s.get('found_by')), q(1 if s.get('http') else 0),
        q(s.get('final_url')), q(1 if s.get('https') else 0), q(s.get('title')),
        q(s.get('title_len')), q(s.get('meta_desc')), q(s.get('h1_count')), q(s.get('words')),
        q(s.get('meta_robots') or ''), q(s.get('x_robots') or ''), q(s.get('robots_http')),
        q(1 if s.get('robots_disallow_all') else 0), q(1 if s.get('robots_sitemap') else 0),
        q(s.get('sitemap_urls')), q(s.get('indexability')), q(s.get('index_reason')),
        q('2026-12-09T18:50:00Z'),
    ]) + ')')
if sites:
    d1('INSERT OR REPLACE INTO sites (dot, domain, found_by, http, final_url, https, title, title_len, meta_desc, h1_count, words, meta_robots, x_robots, robots_http, robots_disallow_all, robots_sitemap, sitemap_urls, indexability, index_reason, checked_at) VALUES ' + ','.join(sites))
print('sites inserted:', len(sites))

# 4. domains
doms = []
for r in rows:
    for d in (r.get('domains') or []):
        doms.append('(' + ','.join([q(r.get('dot_number')), q(d.get('domain')), q(d.get('kind')),
                                    q(d.get('rdap')), q('2026-12-09T18:40:00Z')]) + ')')
for part in chunks(doms, 60):
    d1('INSERT OR REPLACE INTO domains (dot, domain, kind, rdap, checked_at) VALUES ' + ','.join(part))
print('domains inserted:', len(doms))

# 5. name dupes
dupes = []
for r in rows:
    for n in (r.get('near_dupes') or []):
        dupes.append('(' + ','.join([q(r.get('dot_number')), q(n.get('dot')), q(n.get('name')),
                                     q(n.get('city')), q(n.get('state')), q(n.get('ratio'))]) + ')')
for part in chunks(dupes, 60):
    d1('INSERT OR REPLACE INTO name_dupes (dot, other_dot, other_name, other_city, other_state, ratio) VALUES ' + ','.join(part))
print('name_dupes inserted:', len(dupes))

# 6. seed source_state with the live rowsUpdatedAt so the first cron poll is a no-op
try:
    with urllib.request.urlopen('https://data.transportation.gov/api/views/az4n-8mr2.json', timeout=30) as r:
        meta = json.load(r)
    ts = int(meta['rowsUpdatedAt'])
except Exception as e:
    ts = 0
    print('metadata fetch failed:', e)
d1(f"INSERT OR REPLACE INTO source_state (id, rows_updated_at, last_run_at, last_delta_count) VALUES (1, {ts}, '2026-12-09T19:06:00Z', 0)")
print('source_state rowsUpdatedAt =', ts)

# 7. verify
for tbl in ('carriers', 'sites', 'domains', 'name_dupes', 'source_state'):
    res = d1(f'SELECT COUNT(*) AS n FROM {tbl}')
    print(tbl, res[0]['results'][0]['n'])
res = d1("SELECT COUNT(*) AS n FROM domains WHERE rdap='available'")
print('available domains', res[0]['results'][0]['n'])

# 8. dashboard_html.js module
html = open(f'{root}/dashboard/index.html', encoding='utf-8').read()
with open(f'{root}/dashboard_html.js', 'w', encoding='utf-8') as f:
    f.write('// generated from dashboard/index.html - do not edit by hand\n')
    f.write('export default ' + json.dumps(html, ensure_ascii=False) + ';\n')
print('dashboard_html.js bytes', os.path.getsize(f'{root}/dashboard_html.js'))
