"""Daily feed for carrier-radar. Runs on GitHub Actions, no keys, no paid services.

One run:
  1. pull the last 7 days of registrations from the FMCSA census API (rolling window,
     so rows that appear late with an older add_date are not lost),
  2. ask D1 which of those DOT numbers are already enriched,
  3. enrich only the new ones (domains, RDAP, site audit, socials, duplicate names),
  4. write carriers, sites, domains and duplicates to D1, then refresh the counters row.

The per-run cap means a busy week can leave rows unprocessed. Those DOT numbers are kept in
the `deferred` table and enriched first on the next run, before the new window, so a row whose
add_date ages out of the rolling window is never dropped silently.

Environment: CF_TOKEN (D1 edit), CF_ACCOUNT, CF_D1.
"""
import difflib
import json
import subprocess
import os
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pipeline'))
from normalize import candidates, email_kind, tokens  # noqa: E402
from fetch import http, rdap, resolves, parse_site, robots, sitemap_count  # noqa: E402
from problems import classify as classify_site, is_placeholder  # noqa: E402

TOKEN = os.environ['CF_TOKEN']
ACCOUNT = os.environ['CF_ACCOUNT']
DATABASE = os.environ['CF_D1']
D1_URL = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DATABASE}/query'

CENSUS = 'https://data.transportation.gov/resource/az4n-8mr2.json'
# GitHub runner IPs are throttled by the source; the Worker's egress is not. When these are set
# the window is fetched through our own Worker, which returns the source response untouched.
PROXY = (os.environ.get('FEED_PROXY_URL') or '').rstrip('/')
PROXY_TOKEN = os.environ.get('FEED_TOKEN') or ''


def window_request(cutoff, limit, offset=0, proxy=True):
    if PROXY and proxy:
        q = f'{PROXY}/api/census?cutoff={cutoff}&limit={limit}'
        if offset:
            q += f'&offset={offset}'
        return q, {'x-feed-token': PROXY_TOKEN, 'Accept': 'application/json'}
    params = {'$select': FIELDS, '$where': f"add_date >= '{cutoff}'", '$order': 'add_date, dot_number',
              '$limit': str(limit)}
    if offset:
        params['$offset'] = str(offset)
    return CENSUS + '?' + urllib.parse.urlencode(params), {}
FIELDS = ('dot_number,legal_name,dba_name,phy_city,phy_state,phy_zip,phone,cell_phone,'
          'email_address,add_date,power_units,total_drivers,status_code')

WINDOW_DAYS = 7
MAX_PER_RUN = 1200
WINDOW_LIMIT = 10000      # one response carries the whole window; paging only above this
# The source blocks by rate and clears after a quiet period (measured 15-17 Dec), so waiting
# longer between attempts is the right shape and retrying sooner is the wrong one. About ten
# minutes in total, spread out; no parallelism, because a burst is what triggers the block.
REFUSAL_WAITS = (30, 60, 90, 120, 150, 180)          # safety valve: the rest is picked up by the next run
RDAP_THREADS = 8
PROBE_THREADS = 16
DUPES_THREADS = 12
MAX_CANDIDATES = 10
DUPE_RATIO = 0.82

SOCIAL_HOSTS = {
    'facebook.com': 'facebook', 'fb.com': 'facebook',
    'instagram.com': 'instagram',
    'twitter.com': 'x', 'x.com': 'x',
    'linkedin.com': 'linkedin',
    'youtube.com': 'youtube', 'youtu.be': 'youtube',
    'tiktok.com': 'tiktok',
}


# ---------------------------------------------------------------- D1

# Every D1 call adds Cloudflare's own meta.rows_read / rows_written, so a run reports what it
# actually cost instead of what it was expected to cost.
USAGE = {'queries': 0, 'rows_read': 0, 'rows_written': 0}


def d1(sql, tries=3):
    body = json.dumps({'sql': sql}).encode()
    last = None
    for attempt in range(tries):
        req = urllib.request.Request(D1_URL, data=body, method='POST', headers={
            'Authorization': f'Bearer {TOKEN}', 'content-type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                out = json.load(r)
            if not out.get('success'):
                raise RuntimeError('D1 error: ' + json.dumps(out.get('errors'))[:400])
            res = (out.get('result') or [{}])[0]
            meta = res.get('meta') or {}
            USAGE['queries'] += 1
            USAGE['rows_read'] += int(meta.get('rows_read') or 0)
            USAGE['rows_written'] += int(meta.get('rows_written') or 0)
            return res.get('results') or []
        except urllib.error.HTTPError as e:
            text = e.read().decode()[:400]
            last = f'HTTP {e.code}: {text}'
            if 'row read limit' in text or 'exceeded' in text:
                raise SystemExit('D1 quota: ' + text)   # never retry a quota error
            time.sleep(1 + attempt)
    raise RuntimeError('D1 failed: ' + str(last))


def status(phase, **fields):
    """Append a timestamped line to status/feed.log and push it, so a run in progress is visible.

    GitHub only serves a run's log after the job ends, which made every slow run a guess. This
    trail costs nothing: a few hundred bytes and one commit per phase boundary."""
    line = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()) + ' ' + phase
    if fields:
        line += ' ' + json.dumps(fields, ensure_ascii=False, default=str)
    print('STATUS ' + line, flush=True)
    try:
        os.makedirs('status', exist_ok=True)
        with open(os.path.join('status', 'feed.log'), 'a', encoding='utf-8') as f:
            f.write(line + '\n')
        git = ['git', '-c', 'user.email=feed@carrier-radar', '-c', 'user.name=carrier-radar feed']
        subprocess.run(['git', 'add', 'status/feed.log'], check=False, timeout=30)
        subprocess.run(git + ['commit', '-q', '-m', 'status: ' + phase], check=False, timeout=30)
        push = subprocess.run(['git', 'push', '-q', 'origin', 'HEAD:main'], check=False, timeout=60)
        if push.returncode != 0:
            subprocess.run(['git', 'pull', '--rebase', '-q', 'origin', 'main'], check=False, timeout=60)
            subprocess.run(['git', 'push', '-q', 'origin', 'HEAD:main'], check=False, timeout=60)
    except Exception as e:  # noqa: BLE001
        print('status write failed:', repr(e)[:160], flush=True)


def q(v):
    if v is None:
        return 'NULL'
    return "'" + str(v).replace("'", "''") + "'"


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


# ---------------------------------------------------------------- source

def census_window(cutoff):
    """The rolling window, in ONE request.

    Socrata throttles bursts: paging 1,000 rows at a time made the second or third request come
    back 429 on 15 and 16 Dec, and the block follows the requesting IP, so a GitHub runner could
    be blocked for the whole run. The resource accepts $limit above 1,000 and answers the whole
    seven-day window (about 2,600 rows) in a single response, which is one request instead of
    three. Blocks clear in seconds, so the retries are short rather than exponential.
    """
    # Proxy first, then the source directly. A proxy fault (its own 5xx, a bad secret, a
    # Cloudflare egress block) must not fail a run while the source itself is answering, and a
    # direct fault must not fail it while the proxy is. Which one served is written to the status
    # trail; if both refuse, the run still fails loudly rather than reading a refusal as an
    # empty day.
    page, got, served = None, None, None
    for use_proxy in ([True, False] if PROXY else [False]):
        waits = REFUSAL_WAITS if use_proxy else (15, 30)
        for attempt in range(len(waits) + 1):
            url, headers = window_request(cutoff, WINDOW_LIMIT, proxy=use_proxy)
            got = http(url, timeout=120, maxbytes=32_000_000, headers=headers)
            if got['status'] == 200:
                try:
                    data = json.loads(got['body'] or '[]')
                except ValueError:
                    data = None
                if isinstance(data, list):
                    page = data
                    served = 'proxy' if use_proxy else 'direct'
                    break
            if attempt < len(waits):
                wait = waits[attempt]
                print(f'census refused (status {got.get("status")}), waiting {wait}s', flush=True)
                status('census_refused', via='proxy' if use_proxy else 'direct',
                       status=got.get('status'), wait_seconds=wait)
                time.sleep(wait)
        if page is not None:
            break
        if use_proxy:
            status('census_proxy_failed', fallback='direct',
                   status=(got or {}).get('status'), err=(got or {}).get('err'))
    if page is None:
        raise RuntimeError(
            f'census window fetch failed: status {got.get("status") if got else "?"} '
            f'{got.get("err", "") if got else ""}')
    print(f'census window served by {served}: {len(page)} rows', flush=True)
    status('census_window_served', via=served, rows=len(page))
    if len(page) < WINDOW_LIMIT:
        return page
    # more rows than one response can carry: page the remainder
    out = list(page)
    offset = WINDOW_LIMIT
    while True:
        url, headers = window_request(cutoff, WINDOW_LIMIT, offset, proxy=(served == 'proxy'))
        got = http(url, timeout=120, maxbytes=32_000_000, headers=headers)
        if got['status'] != 200:
            raise RuntimeError(f'census window page at offset {offset}: status {got["status"]}')
        part = json.loads(got['body'] or '[]')
        out.extend(part)
        if len(part) < WINDOW_LIMIT or offset > 100000:
            return out
        offset += WINDOW_LIMIT
        time.sleep(5)


def newest_add_date():
    """The newest add_date the source will admit to, from one ordered row.

    Only used when the window comes back empty: the payload then has no rows to read a date
    from, and an empty window is otherwise indistinguishable from a broken fetch. One attempt,
    a short timeout, and an empty string when it is refused, so a throttled source cannot turn
    into a failed run."""
    url = (CENSUS + '?' + urllib.parse.urlencode({
        '$select': 'add_date', '$order': 'add_date DESC', '$limit': '1'}))
    got = http(url, timeout=25, maxbytes=200000, headers={'Accept': 'application/json'})
    if got['status'] == 200:
        try:
            rows = json.loads(got['body'] or '[]')
        except ValueError:
            rows = None
        if isinstance(rows, list) and rows:
            return str(rows[0].get('add_date') or '')
    return ''


def census_by_dot(dots):
    """Fetch specific DOT numbers, including ones whose add_date has left the window.

    A failed request is retried and then raised. Treating a throttled or failed page as "this DOT
    no longer exists" would quietly drop carriers from the carryover cohort, which is the one
    failure this table exists to prevent."""
    out = []
    for part in chunks(list(dots), 50):
        quoted = ','.join("'" + str(d).replace("'", "''") + "'" for d in part)
        params = {'$select': FIELDS, '$where': f'dot_number in({quoted})', '$limit': '1000'}
        url = CENSUS + '?' + urllib.parse.urlencode(params)
        page, got = None, None
        for attempt in range(3):
            got = http(url, timeout=60, maxbytes=8_000_000)
            if got['status'] == 200:
                try:
                    data = json.loads(got['body'] or '[]')
                except ValueError:
                    data = None
                if isinstance(data, list):
                    page = data
                    break
            time.sleep(1.5 * (attempt + 1))
        if page is None:
            raise RuntimeError(
                f'census lookup failed for a chunk of {len(part)} DOT numbers: '
                f'status {got.get("status") if got else "?"} {got.get("err", "") if got else ""}')
        out.extend(page)
        time.sleep(0.3)
    return out


# ---------------------------------------------------------------- deferred cohort

def ensure_deferred_table():
    d1('CREATE TABLE IF NOT EXISTS deferred (dot TEXT PRIMARY KEY, add_date TEXT, '
       'first_seen TEXT, attempts INTEGER NOT NULL DEFAULT 0)')
    # lookups by DOT number alone, so a page view and the counters query read a handful of rows
    d1('CREATE INDEX IF NOT EXISTS idx_domains_dot ON domains(dot)')
    d1('CREATE INDEX IF NOT EXISTS idx_dupes_dot ON name_dupes(dot)')
    d1('CREATE TABLE IF NOT EXISTS dupe_pending (dot TEXT PRIMARY KEY, legal_name TEXT, '
       'attempts INTEGER NOT NULL DEFAULT 0, first_seen TEXT)')


def queue_failed_dupes(failed, now):
    if not failed:
        return
    for part in chunks(failed, 50):
        d1('INSERT INTO dupe_pending (dot, legal_name, attempts, first_seen) VALUES ' + ','.join(
            '(' + ','.join([q(d), q(n), '1', q(now)]) + ')' for d, n in part)
           + ' ON CONFLICT(dot) DO UPDATE SET attempts = dupe_pending.attempts + 1, '
             'legal_name = excluded.legal_name')


def recheck_pending_dupes(now, cap=400):
    """Re-run the duplicate check for DOT numbers whose lookup was refused on an earlier run.

    A refusal is not an answer about the carrier. dupe_lookup returns None only when the
    request itself failed, never to mean "no duplicates", so a refused row stays queued with
    its attempt count recorded and no expiry: dropping it after a few tries would turn the
    source's bad day into our data loss. Only a conclusive answer (a list, empty or not)
    closes the row."""
    pending = d1('SELECT dot, legal_name, attempts FROM dupe_pending ORDER BY first_seen LIMIT %d' % cap)
    if not pending:
        return {'pending': 0, 'answered': 0, 'refused': 0, 'queue_now': 0}
    recovered, still = [], []
    for row in pending:
        name = row.get('legal_name') or ''
        out = dupe_lookup(str(row['dot']), name)
        if out is None:
            still.append(row)
        else:
            recovered.append((str(row['dot']), out))
    rows = []
    for dot, out in recovered:
        for n in out:
            rows.append('(' + ','.join([q(dot), q(n['dot']), q(n['name']), q(n['city']),
                                        q(n['state']), q(n['ratio'])]) + ')')
    for part in chunks(rows, 60):
        d1('INSERT OR REPLACE INTO name_dupes (dot, other_dot, other_name, other_city, other_state, '
           'ratio) VALUES ' + ','.join(part))
    for part in chunks([dot for dot, _ in recovered], 100):
        d1('DELETE FROM dupe_pending WHERE dot IN (' + ','.join(q(d) for d in part) + ')')
    for part in chunks([str(r['dot']) for r in still], 100):
        d1('UPDATE dupe_pending SET attempts = attempts + 1 WHERE dot IN ('
           + ','.join(q(d) for d in part) + ')')
    left = d1('SELECT count(*) AS n FROM dupe_pending')
    queue_now = int((left[0] or {}).get('n') or 0) if left else None
    return {'pending': len(pending), 'answered': len(recovered),
            'refused': len(still), 'queue_now': queue_now}
    d1('CREATE TABLE IF NOT EXISTS site_problems (dot TEXT NOT NULL, problem TEXT NOT NULL, '
       'evidence TEXT NOT NULL, placeholder INTEGER NOT NULL DEFAULT 0, checked_at TEXT, '
       'PRIMARY KEY (dot, problem))')
    d1('CREATE INDEX IF NOT EXISTS idx_sp_problem ON site_problems(problem, dot)')
    d1('CREATE TABLE IF NOT EXISTS problem_counts (problem TEXT PRIMARY KEY, sites INTEGER NOT NULL, '
       'placeholders INTEGER NOT NULL DEFAULT 0, updated_at TEXT)')


def read_deferred():
    return d1('SELECT dot, add_date, attempts FROM deferred ORDER BY first_seen')


def replace_deferred(rows):
    d1('DELETE FROM deferred')
    for part in chunks(rows, 50):
        d1('INSERT OR REPLACE INTO deferred (dot, add_date, first_seen, attempts) VALUES ' + ','.join(
            '(' + ','.join([q(str(r['dot'])), q(r.get('add_date') or ''),
                            q(r.get('first_seen') or ''), str(int(r.get('attempts') or 0))]) + ')'
            for r in part))


def socials_in(html_text, final_url):
    found = {}
    low = html_text.lower()
    for host, name in SOCIAL_HOSTS.items():
        i = 0
        while True:
            i = low.find(host, i)
            if i < 0:
                break
            start = low.rfind('http', max(0, i - 120), i)
            if start >= 0:
                end = low.find('"', i)
                if end < 0:
                    end = low.find("'", i)
                if end > i:
                    link = html_text[start:end].strip().rstrip('/')
                    if len(link) < 200 and name not in found:
                        found[name] = link
            i += len(host)
    return found


# ---------------------------------------------------------------- enrichment

def dupe_lookup(dot, legal_name):
    """Near-duplicate names for one carrier, or None when the lookup itself failed.

    None is not an empty list: a throttled census request used to look like "no duplicates",
    which quietly cost the check on part of a batch on 2026-12-14."""
    toks = [t for t in tokens(legal_name) if len(t) > 3]
    if not toks:
        return []
    prefix = toks[0][:8]
    url = (CENSUS + '?' + urllib.parse.urlencode({
        '$select': 'dot_number,legal_name,phy_city,phy_state',
        '$where': f"status_code='A' AND legal_name like '{prefix}%'",
        '$limit': '400',
    }))
    cand = None
    for attempt in range(3):
        got = http(url, timeout=25)
        if got['status'] == 200:
            try:
                data = json.loads(got['body'] or '[]')
            except ValueError:
                data = None
            if isinstance(data, list):
                cand = data
                break
        time.sleep(1.5 * (attempt + 1))
    if cand is None:
        return None
    base = ' '.join(tokens(legal_name))
    out = []
    for c in cand:
        if str(c.get('dot_number')) == str(dot):
            continue
        other = ' '.join(tokens(c.get('legal_name')))
        ratio = difflib.SequenceMatcher(None, base, other).ratio()
        if ratio >= DUPE_RATIO:
            out.append({'dot': c.get('dot_number'), 'name': c.get('legal_name'),
                        'city': c.get('phy_city'), 'state': c.get('phy_state'),
                        'ratio': round(ratio, 3)})
    out.sort(key=lambda x: -x['ratio'])
    return out


def enrich(rows):
    t0 = time.time()
    for r in rows:
        kind, dom = email_kind(r.get('email_address'))
        r['email_kind'] = kind
        r['email_domain'] = dom

    # 1. domain candidates
    jobs = []
    for r in rows:
        existing = r['email_domain'] if r['email_kind'] == 'own' else None
        cands = candidates(r.get('legal_name'), r.get('dba_name'), existing)
        if existing:
            cands = [(existing, 'existing:email')] + [c for c in cands if c[0] != existing]
        r['_cands'] = cands[:MAX_CANDIDATES]
        for c, k in r['_cands']:
            jobs.append((r['dot_number'], c if '.' in c else c + '.com', k))

    def check(job):
        dot, dom, kind = job
        return (dot, dom, kind, rdap(dom))

    print(f'rdap: {len(jobs)} checks queued', flush=True)
    status('rdap_start', checks=len(jobs))
    with ThreadPoolExecutor(max_workers=RDAP_THREADS) as ex:
        res = list(ex.map(check, jobs))
    by = {}
    for dot, dom, kind, st in res:
        by.setdefault(dot, []).append({'domain': dom, 'kind': kind, 'rdap': st})
    rdap_secs = time.time() - t0

    for r in rows:
        r['domains'] = by.get(r['dot_number'], [])

    # 2. fetch the registered candidates, keep the one that is really this carrier
    t1 = time.time()
    to_probe = [(r['dot_number'], d['domain']) for r in rows for d in r['domains']
                if d['rdap'] == 'registered']

    def probe(job):
        dot, dom = job
        if not resolves(dom):
            return (dot, dom, None)
        got = http('https://' + dom, timeout=4)
        if got['status'] == 0:
            got = http('http://' + dom, timeout=4)
        if got['status'] == 0:
            return (dot, dom, None)
        return (dot, dom, parse_site(got))

    print(f'site probes: {len(to_probe)} queued', flush=True)
    status('probes_start', probes=len(to_probe), rdap_seconds=round(rdap_secs, 1))
    with ThreadPoolExecutor(max_workers=PROBE_THREADS) as ex:
        probes = list(ex.map(probe, to_probe))
    probe_secs = time.time() - t1
    sites_by = {}
    for dot, dom, site in probes:
        sites_by[(dot, dom)] = site

    for r in rows:
        phones = ''.join(ch for ch in (r.get('phone') or '') + (r.get('cell_phone') or '') if ch.isdigit())
        last7 = phones[-7:] if len(phones) >= 7 else ''
        city = (r.get('phy_city') or '').upper()
        name_toks = [t for t in tokens(r.get('legal_name')) if len(t) > 3]
        best = None
        for d in r['domains']:
            s = sites_by.get((r['dot_number'], d['domain']))
            if not s:
                continue
            txt = s['text'].upper()
            hits = sum(1 for t in name_toks if t in txt)
            phone_hit = bool(last7) and last7 in ''.join(ch for ch in s['text'] if ch.isdigit())
            city_hit = bool(city) and city in txt
            score = (2 if phone_hit else 0) + (1 if city_hit else 0) + min(hits, 2)
            d['verified'] = score >= 2
            d['score'] = score
            if best is None or score > best[0]:
                best = (score, d, s)
        if best and best[1].get('verified'):
            r['_site'] = (best[1], best[2])
        else:
            r['_site'] = None
            r['site'] = None

    # robots.txt and sitemap.xml for every chosen site, in parallel. Done one site at a time
    # this was the whole run: on 16 Dec 155 sites at up to 24 seconds each held the step for
    # over an hour before anything was written.
    def audit(item):
        dot, d = item
        base = 'https://' + d['domain']
        return (dot, robots(base), sitemap_count(base))

    chosen = [(r['dot_number'], r['_site'][0]) for r in rows if r.get('_site')]
    with ThreadPoolExecutor(max_workers=PROBE_THREADS) as ex:
        audited = {dot: (rb, sm) for dot, rb, sm in ex.map(audit, chosen)}
    print(f'site audit: {len(chosen)} sites in {round(time.time() - t1, 1)}s', flush=True)
    status('audit_done', sites=len(chosen), seconds=round(time.time() - t1, 1))

    for r in rows:
        if not r.get('_site'):
            continue
        d, s = r['_site']
        rb, sm = audited.get(r['dot_number'], ({'http': 0, 'disallow_all': False, 'sitemap': False}, (0, 0)))
        blocked = ('noindex' in s['meta_robots']) or ('noindex' in s['x_robots']) or rb['disallow_all']
        socials = socials_in(s['text'] + ' ' + s.get('title', ''), s['final_url'])
        r['site'] = {
            'domain': d['domain'], 'found_by': d['kind'], 'http': s['status'],
            'final_url': s['final_url'], 'https': 1 if s['https'] else 0,
            'title': s['title'], 'title_len': s['title_len'], 'meta_desc': s['meta_desc'],
            'h1_count': s['h1_count'], 'words': s['words'],
            'meta_robots': s['meta_robots'], 'x_robots': s['x_robots'],
            'robots_http': rb['http'], 'robots_disallow_all': 1 if rb['disallow_all'] else 0,
            'robots_sitemap': 1 if rb['sitemap'] else 0, 'sitemap_urls': sm[1],
            'indexability': 'blocked' if blocked else 'allowed',
            'index_reason': ('meta robots noindex' if 'noindex' in s['meta_robots']
                             else 'x-robots-tag noindex' if 'noindex' in s['x_robots']
                             else 'robots.txt disallow /' if rb['disallow_all']
                             else 'no blocking signal'),
            'socials': ','.join(f'{k}:{v}' for k, v in socials.items()),
            'viewport': 1 if s.get('viewport') else 0,
            'canonical': 1 if s.get('canonical') else 0,
            'jsonld': int(s.get('jsonld') or 0),
            'wordpress': 1 if s.get('wordpress') else 0,
            'bytes': int(s.get('bytes') or 0),
            'ms': int(s.get('ms') or 0),
        }

    # 3. duplicate names, matched in memory against the window and the names D1 already holds.
    # Asking the census once per carrier was both slow and the exact request the throttler hit.
    t2 = time.time()
    status('dupes_start', carriers=len(rows))
    pool = []
    for e in d1('SELECT dot, legal_name, city, state FROM carriers'):
        pool.append((str(e['dot']), e.get('legal_name') or '', e.get('city') or '', e.get('state') or ''))
    for r in rows:
        pool.append((str(r['dot_number']), r.get('legal_name') or '',
                     r.get('phy_city') or '', r.get('phy_state') or ''))
    buckets = {}
    for item in pool:
        toks = [t for t in tokens(item[1]) if len(t) > 3]
        if toks:
            buckets.setdefault(toks[0][:8], []).append(item)
    for r in rows:
        toks = [t for t in tokens(r.get('legal_name')) if len(t) > 3]
        r['near_dupes'] = []
        if not toks:
            continue
        base = ' '.join(tokens(r.get('legal_name')))
        out = []
        for dot, name, city, state in buckets.get(toks[0][:8], []):
            if dot == str(r['dot_number']):
                continue
            ratio = difflib.SequenceMatcher(None, base, ' '.join(tokens(name))).ratio()
            if ratio >= DUPE_RATIO:
                out.append({'dot': dot, 'name': name, 'city': city, 'state': state,
                            'ratio': round(ratio, 3)})
        out.sort(key=lambda x: -x['ratio'])
        r['near_dupes'] = out
    dupe_secs = time.time() - t2
    status('dupes_done', seconds=round(dupe_secs, 1), pool=len(pool))
    failed_dupes = []

    return {
        'rdap_checks': len(jobs), 'rdap_seconds': round(rdap_secs, 1),
        'probes': len(to_probe), 'probe_seconds': round(probe_secs, 1),
        'dupe_seconds': round(dupe_secs, 1),
        'sites_found': sum(1 for r in rows if r.get('site')),
        'with_socials': sum(1 for r in rows if (r.get('site') or {}).get('socials')),
        'available': sum(1 for r in rows for d in r['domains'] if d['rdap'] == 'available'),
        'with_dupes': sum(1 for r in rows if r.get('near_dupes')),
    }, failed_dupes


# ---------------------------------------------------------------- writes

def write(rows, now):
    carriers, sites, domains, dupes = [], [], [], []
    for r in rows:
        dot = str(r['dot_number'])
        # Every candidate we checked, with its result, in one compact field on the carrier row:
        # "acme.com:registered;acmetruck.com:available". The per-row domains table now keeps only
        # the available domains and the domain a site resolved on, which is what the dashboard and
        # the counts read. What is not lost is the audit trail: this says which names were tried
        # on which date (enriched_at), so a later run need not repeat the RDAP lookups.
        checked = ';'.join(f"{d['domain']}:{d['rdap']}" for d in r['domains'])
        carriers.append((dot, '(' + ','.join([
            q(dot), q(r.get('legal_name') or ''), q(r.get('dba_name') or ''),
            q(r.get('phy_city') or ''), q(r.get('phy_state') or ''), q(r.get('phy_zip') or ''),
            q(r.get('phone') or ''), q(r.get('cell_phone') or ''), q((r.get('email_address') or '').strip().lower()),
            q(r['email_kind']), q(r['email_domain']), q(r.get('add_date') or ''),
            q(r.get('power_units') or ''), q(r.get('total_drivers') or ''), q(r.get('status_code') or ''),
            q(now), q(now), q(now), q(checked),
        ]) + ')'))
        s = r.get('site')
        if s:
            sites.append('(' + ','.join([
                q(dot), q(s['domain']), q(s['found_by']), q(s['http']), q(s['final_url']),
                q(s['https']), q(s['title']), q(s['title_len']), q(s['meta_desc']), q(s['h1_count']),
                q(s['words']), q(s['meta_robots']), q(s['x_robots']), q(s['robots_http']),
                q(s['robots_disallow_all']), q(s['robots_sitemap']), q(s['sitemap_urls']),
                q(s['indexability']), q(s['index_reason']), q(now), q(s.get('socials') or ''),
                q(s.get('viewport')), q(s.get('canonical')), q(s.get('jsonld')), q(s.get('wordpress')),
                q(s.get('bytes')), q(s.get('ms')),
            ]) + ')')
        keep = s['domain'] if s else None
        for d in r['domains']:
            # Only the domain a site actually resolved on keeps its own row. Every candidate
            # checked, available or registered, is recorded in domains_checked on the carrier row:
            # at 4-5 written rows per domain row, per-row storage was the whole write budget.
            if d['domain'] == keep:
                domains.append('(' + ','.join([q(dot), q(d['domain']), q(d['kind']), q(d['rdap']), q(now)]) + ')')
        for n in r['near_dupes']:
            dupes.append('(' + ','.join([q(dot), q(n['dot']), q(n['name']), q(n['city']),
                                         q(n['state']), q(n['ratio'])]) + ')')

    # carriers go last: a carrier row is what marks a DOT as enriched, so if a write fails part way
    # (a D1 quota block, for example) the DOT stays unknown and the next run enriches it again
    # instead of leaving it half-written with no domains or duplicates.
    for part in chunks(sites, 20):
        d1('INSERT OR REPLACE INTO sites (dot, domain, found_by, http, final_url, https, title, title_len, '
           'meta_desc, h1_count, words, meta_robots, x_robots, robots_http, robots_disallow_all, '
           'robots_sitemap, sitemap_urls, indexability, index_reason, checked_at, socials, viewport, '
           'canonical, jsonld, wordpress, bytes, ms) VALUES '
           + ','.join(part))
    for part in chunks(domains, 60):
        d1('INSERT OR REPLACE INTO domains (dot, domain, kind, rdap, checked_at) VALUES ' + ','.join(part))
    for part in chunks(dupes, 60):
        d1('INSERT OR REPLACE INTO name_dupes (dot, other_dot, other_name, other_city, other_state, ratio) '
           'VALUES ' + ','.join(part))
    for part in chunks(carriers, 25):
        d1('INSERT OR REPLACE INTO carriers (dot, legal_name, dba_name, city, state, zip, phone, cell, '
           'email, email_kind, email_domain, add_date, power_units, drivers, status_code, first_seen, '
           'updated_at, enriched_at, domains_checked) VALUES ' + ','.join(v for _, v in part))
        # Publish this batch as it lands: a carrier row is what makes a DOT real, so its problem
        # rows and the counters that go with them are written right after it. A long run then
        # fills the panel in batches instead of holding everything until the last carrier, and a
        # DOT with no carrier row is never visible in a category.
        rebuild_problems([d for d, _ in part], now)
    # The counters are derived from site_problems, so they are rebuilt once here instead of after
    # every 25-carrier batch: 38 rebuilds of a 15-row table cost 1,140 writes a run.
    refresh_problem_counts(now)
    return {'carrier_rows': len(carriers), 'site_rows': len(sites),
            'domain_rows': len(domains), 'dupe_rows': len(dupes)}


SITE_COLS = ('dot, title, meta_desc, words, h1_count, indexability, index_reason, meta_robots, '
             'x_robots, robots_http, robots_disallow_all, robots_sitemap, sitemap_urls, https, '
             'final_url, domain, checked_at, viewport, canonical, jsonld, wordpress, bytes, ms')


def site_rows(dots=None):
    """The stored audit of every site, or of the given DOT numbers, read in keyset pages."""
    out = []
    if dots is None:
        after = ''
        while True:
            part = d1('SELECT %s FROM sites WHERE domain IS NOT NULL AND dot > %s '
                      'ORDER BY dot LIMIT 1000' % (SITE_COLS, q(after)))
            out.extend(part)
            if len(part) < 1000:
                return out
            after = part[-1]['dot']
    for part in chunks(sorted(set(dots)), 200):
        out.extend(d1('SELECT %s FROM sites WHERE domain IS NOT NULL AND dot IN (%s)'
                      % (SITE_COLS, ','.join(q(d) for d in part))))
    return out


def rebuild_problems(dots, now):
    """Recompute the shared site problems for the given DOT numbers (all sites when None).

    Nothing is fetched again: every problem is derived from columns the audit already wrote,
    so this is a read of the sites table plus the problem rows it replaces. The counters the
    dashboard reads are recomputed from site_problems itself, so a count can never disagree
    with the list behind it."""
    rows = site_rows(dots)
    if dots is None:
        d1('DELETE FROM site_problems')
    else:
        for part in chunks(sorted(set(dots)), 200):
            d1('DELETE FROM site_problems WHERE dot IN (%s)' % ','.join(q(d) for d in part))
    ins = []
    for s in rows:
        ph = 1 if is_placeholder(s.get('title')) else 0
        for problem, evidence in classify_site(s):
            ins.append('(' + ','.join([q(s['dot']), q(problem), q(evidence), str(ph),
                                       q(s.get('checked_at') or '')]) + ')')
    for part in chunks(ins, 40):
        d1('INSERT OR REPLACE INTO site_problems (dot, problem, evidence, placeholder, checked_at) '
           'VALUES ' + ','.join(part))
    return {'sites_classified': len(rows), 'problem_rows': len(ins)}


def refresh_problem_counts(now):
    """Rebuild the counters the dashboard reads from site_problems. Once per run, not per batch."""
    agg = d1('SELECT problem, COUNT(*) AS n, SUM(placeholder) AS ph FROM site_problems '
             'GROUP BY problem')
    d1('DELETE FROM problem_counts')
    if agg:
        d1('INSERT OR REPLACE INTO problem_counts (problem, sites, placeholders, updated_at) VALUES '
           + ','.join('(' + ','.join([q(a['problem']), str(int(a['n'] or 0)),
                                      str(int(a['ph'] or 0)), q(now)]) + ')' for a in agg))
    return {'problems': len(agg)}


def refresh_summary(now):
    """One row the Worker can read instead of counting the table on every page view."""
    row = d1("""SELECT
        (SELECT COUNT(*) FROM carriers) AS carriers,
        (SELECT COUNT(*) FROM sites WHERE domain IS NOT NULL) AS with_site,
        (SELECT COUNT(*) FROM carriers WHERE email_kind = 'free') AS free_email,
        (SELECT COUNT(*) FROM (
            SELECT dot FROM domains WHERE rdap = 'available'
            UNION
            SELECT dot FROM carriers WHERE domains_checked LIKE '%:available%')) AS available_domains,
        (SELECT COUNT(DISTINCT dot) FROM name_dupes) AS with_dupes,
        (SELECT COUNT(*) FROM sites WHERE indexability = 'blocked') AS blocked,
        (SELECT COUNT(*) FROM sites WHERE socials IS NOT NULL AND socials <> '') AS with_socials,
        (SELECT group_concat(DISTINCT state) FROM carriers) AS states""")[0]
    d1("""INSERT OR REPLACE INTO summary (id, carriers, with_site, free_email, available_domains,
        with_dupes, blocked, with_socials, states, updated_at) VALUES (1, {c}, {s}, {f}, {a}, {d}, {b}, {so}, {st}, {now})""".format(
        c=int(row['carriers'] or 0), s=int(row['with_site'] or 0), f=int(row['free_email'] or 0),
        a=int(row['available_domains'] or 0), d=int(row['with_dupes'] or 0), b=int(row['blocked'] or 0),
        so=int(row['with_socials'] or 0), st=q(row['states'] or ''), now=q(now)))
    return row


def main():
    started = time.time()
    limit = None
    for i, a in enumerate(sys.argv):
        if a == '--limit' and i + 1 < len(sys.argv):
            limit = int(sys.argv[i + 1])
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    cutoff = time.strftime('%Y%m%d', time.gmtime(time.time() - WINDOW_DAYS * 86400))

    ensure_deferred_table()
    deferred = {str(r['dot']): {'dot': str(r['dot']), 'add_date': r.get('add_date') or '',
                                'first_seen': r.get('first_seen') or now,
                                'attempts': int(r.get('attempts') or 0)}
                for r in read_deferred()}
    deferred_known = set()
    for part in chunks(list(deferred.keys()), 200):
        if not part:
            continue
        deferred_known |= {str(r['dot']) for r in d1(
            'SELECT dot FROM carriers WHERE enriched_at IS NOT NULL AND dot IN ('
            + ','.join(q(d) for d in part) + ')')}

    status('window_start', cutoff=cutoff)
    window = census_window(cutoff)
    # The data date comes from the payload the run actually received, not from a second request
    # that the source may refuse. Every run states it, so nobody has to ask what date the data
    # carries before reading a zero.
    data_date = max((str(r.get('add_date') or '') for r in window), default='')
    print(f'window since {cutoff}: {len(window)} rows; newest add_date in the payload: '
          f'{data_date or "none"}', flush=True)
    status('window_done', cutoff=cutoff, rows=len(window), data_date=data_date or 'none')

    known = {str(r['dot']) for r in d1(
        f"SELECT dot FROM carriers WHERE enriched_at IS NOT NULL AND add_date >= '{cutoff}'")}
    if not window and known:
        probe = newest_add_date()
        if probe and probe < cutoff:
            print(f'data date {probe} is older than the window start {cutoff}: the source has '
                  'published no registrations inside the window, so there is nothing to enrich',
                  flush=True)
            status('window_empty_stale', cutoff=cutoff, data_date=probe, known=len(known))
            return
        raise RuntimeError(
            f'window is empty but D1 already holds {len(known)} enriched rows for it, and the '
            f'source reports newest add_date {probe or "unreadable"}: that is a fetch problem, '
            'not a quiet day')

    # the carried-over cohort goes first, before anything from the new window
    carried, missing = [], []
    if deferred:
        found = {str(r['dot_number']): r for r in census_by_dot(deferred.keys())}
        for dot, rec in deferred.items():
            if dot in deferred_known or dot in known:
                continue                      # already enriched by an earlier run
            if dot in found:
                carried.append(found[dot])
            else:
                rec['attempts'] += 1
                missing.append(rec)

    carried_dots = {str(r['dot_number']) for r in carried}
    fresh = [r for r in window
             if str(r.get('dot_number')) not in known
             and str(r.get('dot_number')) not in carried_dots
             and str(r.get('dot_number')) not in deferred]
    candidates = carried + fresh
    todo = candidates[:limit or MAX_PER_RUN]
    todo_dots = {str(r['dot_number']) for r in todo}
    print(f'deferred in: {len(deferred)} (fetched {len(carried)}, not in census {len(missing)}) '
          f'| already enriched in window: {len(known)} | new in window: {len(fresh)} '
          f'| to enrich now: {len(todo)}')

    if todo:
        stats, failed_dupes = enrich(todo)
        print('enrichment:', json.dumps(stats))
        wrote = write(todo, now)
        queue_failed_dupes(failed_dupes, now)
        print('writes:', json.dumps(wrote))


    # what is left becomes exactly next run's carried-over cohort
    kept = []
    for r in candidates:
        dot = str(r['dot_number'])
        if dot in todo_dots:
            continue
        kept.append(deferred.get(dot) or {'dot': dot, 'add_date': r.get('add_date') or '',
                                          'first_seen': now, 'attempts': 0})
    dropped = [m for m in missing if m['attempts'] >= 3]
    kept.extend(m for m in missing if m['attempts'] < 3)
    replace_deferred(kept)
    print(f'deferred out: {len(kept)} | dropped (absent from census after 3 runs): {len(dropped)}')
    print('deferred dots: ' + ','.join(sorted(r['dot'] for r in kept)))
    summary = refresh_summary(now)
    print('summary row:', json.dumps(summary))
    try:
        print('dupe re-check:', json.dumps(recheck_pending_dupes(now)))
    except Exception as e:  # noqa: BLE001
        print('dupe re-check failed:', repr(e)[:200])
        traceback.print_exc()
    status('done', enriched=len(todo), usage=USAGE,
           seconds=round(time.time() - started, 1), data_date=data_date or 'none')
    print('d1 usage (Cloudflare meta):', json.dumps(USAGE))
    print(f'total seconds: {round(time.time() - started, 1)}')


if __name__ == '__main__':
    main()
