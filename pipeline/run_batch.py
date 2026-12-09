"""Free-only enrichment pipeline. Usage: python run_batch.py <stage> [args]
Stages: domains | dupes | osm | dashboard | all"""
import json, re, sys, time, difflib, urllib.parse
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, '/downloads/carrier-radar/pipeline')
from normalize import candidates, email_kind, tokens
from fetch import http, rdap, resolves, parse_site, robots, sitemap_count

DATA = '/downloads/carrier-radar/data'
BATCH = DATA + '/batch.json'

def load():
    return json.load(open(BATCH))

def save(rows):
    json.dump(rows, open(BATCH, 'w'), indent=1)

def stage_domains(limit=None, threads=5):
    rows = load()
    rows = rows[:limit] if limit else rows
    # 1. build candidate lists
    jobs = []
    for r in rows:
        kind, dom = email_kind(r.get('email_address'))
        r['email_kind'] = kind; r['email_domain'] = dom
        existing = dom if kind == 'own' else None
        cands = candidates(r.get('legal_name'), r.get('dba_name'), existing)
        # existing domain first so we learn its state cheaply
        if existing: cands = [('x','')] and ([ (existing, 'existing:email') ] + [c for c in cands if c[0] != existing])
        r['_cands'] = [c[0] for c in cands][:10]
        for c, k in cands[:10]:
            dom = c if '.' in c else c + '.com'
            jobs.append((r['dot_number'], dom, k))
    # 2. rdap in parallel
    def check(job):
        dot, dom, kind = job
        st = rdap(dom)
        return (dot, dom, kind, st)
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=threads) as ex:
        res = list(ex.map(check, jobs))
    rdap_secs = time.time() - t0
    by = {}
    for dot, dom, kind, st in res:
        by.setdefault(dot, []).append({'domain': dom, 'kind': kind, 'rdap': st})
    # 3. for registered ones, does it resolve / serve / belong to this company
    to_probe = []
    for r in rows:
        r['domains'] = by.get(r['dot_number'], [])
        for d in r['domains']:
            if d['rdap'] == 'registered':
                to_probe.append((r['dot_number'], d['domain']))
    def probe(job):
        dot, dom = job
        if not resolves(dom): return (dot, dom, {'resolves': False})
        got = http('https://' + dom, timeout=12)
        if got['status'] == 0: got = http('http://' + dom, timeout=12)
        if got['status'] == 0: return (dot, dom, {'resolves': True, 'site': None})
        site = parse_site(got)
        return (dot, dom, {'resolves': True, 'site': site})
    t1 = time.time()
    with ThreadPoolExecutor(max_workers=threads) as ex:
        probes = list(ex.map(probe, to_probe))
    probe_secs = time.time() - t1
    pm = {}
    for dot, dom, info in probes: pm[(dot, dom)] = info
    # 4. verify ownership + indexability for the carrier's own domain
    for r in rows:
        phones = re.sub(r'\D', '', (r.get('phone') or '') + (r.get('cell_phone') or ''))
        last7 = phones[-7:] if len(phones) >= 7 else ''
        city = (r.get('phy_city') or '').upper()
        name_toks = [t for t in tokens(r.get('legal_name')) if len(t) > 3]
        best = None
        for d in r['domains']:
            info = pm.get((r['dot_number'], d['domain']))
            if not info or not info.get('site'): continue
            s = info['site']
            txt = s['text'].upper()
            hits = sum(1 for t in name_toks if t in txt)
            phone_hit = bool(last7) and last7 in re.sub(r'\D', '', s['text'])
            city_hit = city and city in txt
            score = (2 if phone_hit else 0) + (1 if city_hit else 0) + min(hits, 2)
            d['verified'] = score >= 2
            d['score'] = score
            d['phone_match'] = phone_hit
            d['city_match'] = bool(city_hit)
            if best is None or score > best[0]: best = (score, d, s, info)
        if best and best[1].get('verified'):
            d, s = best[1], best[2]
            base = 'https://' + d['domain']
            rb = robots(base); sm = sitemap_count(base)
            blocked = ('noindex' in s['meta_robots']) or ('noindex' in s['x_robots']) or rb['disallow_all']
            r['site'] = {'domain': d['domain'], 'found_by': d['kind'], 'http': s['status'],
                'final_url': s['final_url'], 'https': s['https'], 'title': s['title'], 'title_len': s['title_len'],
                'meta_desc': s['meta_desc'], 'h1_count': s['h1_count'], 'viewport': s['viewport'],
                'meta_robots': s['meta_robots'], 'x_robots': s['x_robots'], 'canonical': s['canonical'],
                'jsonld': s['jsonld'], 'wordpress': s['wordpress'], 'words': s['words'],
                'robots_http': rb['http'], 'robots_disallow_all': rb['disallow_all'],
                'robots_sitemap': rb['sitemap'], 'sitemap_http': sm[0], 'sitemap_urls': sm[1],
                'indexability': 'blocked' if blocked else 'allowed',
                'index_reason': ('meta robots noindex' if 'noindex' in s['meta_robots']
                                 else 'x-robots-tag noindex' if 'noindex' in s['x_robots']
                                 else 'robots.txt disallow /' if rb['disallow_all'] else 'no blocking signal')}
        else:
            r['site'] = None
            held = [d for d in r['domains'] if d['rdap'] == 'registered' and d.get('resolves')]
            r['domain_status'] = ('domain registered but no live site' if held else
                                  'no site found by name' )
    save(rows)
    print(json.dumps({'rows': len(rows), 'rdap_checks': len(jobs), 'rdap_seconds': round(rdap_secs,1),
                      'probes': len(to_probe), 'probe_seconds': round(probe_secs,1),
                      'sites_found': sum(1 for r in rows if r.get('site')),
                      'available_candidates': sum(1 for r in rows for d in r['domains'] if d['rdap']=='available')}, indent=1))

def stage_dupes(threads=6):
    rows = load()
    def q(r):
        toks = [t for t in tokens(r.get('legal_name')) if len(t) > 3]
        if not toks: return (r['dot_number'], [])
        prefix = toks[0][:8]
        sql = ("https://data.transportation.gov/resource/az4n-8mr2.json?$select=dot_number,legal_name,phy_city,phy_state"
               "&$where=" + urllib.parse.quote("status_code='A' AND legal_name like '" + prefix + "%'", safe='') +
               "&$limit=400")
        got = http(sql, timeout=25)
        try: cand = json.loads(got['body'])
        except Exception: return (r['dot_number'], [])
        base = ' '.join(tokens(r.get('legal_name')))
        out = []
        for c in cand:
            if str(c.get('dot_number')) == str(r['dot_number']): continue
            other = ' '.join(tokens(c.get('legal_name')))
            ratio = difflib.SequenceMatcher(None, base, other).ratio()
            if ratio >= 0.82:
                out.append({'dot': c.get('dot_number'), 'name': c.get('legal_name'),
                            'city': c.get('phy_city'), 'state': c.get('phy_state'), 'ratio': round(ratio, 3)})
        out.sort(key=lambda x: -x['ratio'])
        return (r['dot_number'], out)
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=threads) as ex:
        res = dict(ex.map(q, rows))
    for r in rows:
        r['near_dupes'] = res.get(r['dot_number'], [])
    save(rows)
    print(json.dumps({'rows': len(rows), 'seconds': round(time.time()-t0,1),
        'with_near_dupes': sum(1 for r in rows if r.get('near_dupes')),
        'total_matches': sum(len(r.get('near_dupes') or []) for r in rows)}, indent=1))

def stage_osm(sleep=1.05):
    rows = load()
    t0 = time.time(); hit = 0
    for r in rows:
        qname = ' '.join([r.get('legal_name') or '', r.get('phy_city') or '', r.get('phy_state') or ''])
        url = ('https://nominatim.openstreetmap.org/search?format=json&limit=3&q=' +
               urllib.parse.quote(qname))
        got = http(url, timeout=20)
        res = []
        try:
            res = json.loads(got['body'])
        except Exception:
            res = []
        toks = [t for t in tokens(r.get('legal_name')) if len(t) > 3]
        match = None
        for p in res:
            nm = (p.get('display_name') or '').upper()
            if any(t in nm for t in toks):
                match = {'name': p.get('display_name', '')[:120], 'type': p.get('type'), 'lat': p.get('lat'), 'lon': p.get('lon')}
                break
        r['osm'] = match
        if match: hit += 1
        time.sleep(sleep)
    save(rows)
    print(json.dumps({'rows': len(rows), 'osm_matches': hit, 'seconds': round(time.time()-t0,1)}, indent=1))

def stage_gleif(sleep=1.05):
    """Free legal-entity cross-check. Keyless, CC0, ~60 requests/minute."""
    rows = load(); t0 = time.time(); hit = 0
    for r in rows:
        name = (r.get('legal_name') or '')
        url = ('https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D='
               + urllib.parse.quote(name) + '&page%5Bsize%5D=3')
        got = http(url, timeout=20)
        m = None
        try:
            for d in json.loads(got['body']).get('data', []):
                e = d['attributes']['entity']
                m = {'lei': d.get('id'), 'name': e.get('legalName', {}).get('name'),
                     'country': e.get('legalAddress', {}).get('country'),
                     'city': e.get('legalAddress', {}).get('city'),
                     'status': d['attributes'].get('registration', {}).get('status')}
                break
        except Exception:
            m = None
        r['gleif'] = m
        if m: hit += 1
        time.sleep(sleep)
    save(rows)
    print(json.dumps({'rows': len(rows), 'gleif_matches': hit,
                      'seconds': round(time.time()-t0,1),
                      'per_minute': round(len(rows)/((time.time()-t0)/60),1)}, indent=1))

if __name__ == '__main__':
    st = sys.argv[1] if len(sys.argv) > 1 else 'all'
    lim = int(sys.argv[2]) if len(sys.argv) > 2 else None
    if st == 'domains': stage_domains(lim)
    elif st == 'dupes': stage_dupes()
    elif st == 'osm': stage_osm()
    elif st == 'gleif': stage_gleif()
