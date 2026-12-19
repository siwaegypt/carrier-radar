"""Re-audit every site the crawl already found, and add the checks it used to throw away.

Nothing here touches carriers, domains, duplicate names or the outreach table: it updates the
`sites` row for each stored domain, then republishes that batch's site problems. A site whose
page cannot be fetched this time keeps its previous audit rather than being overwritten with
empties, which would turn "unreachable right now" into a false claim about its content.

    CF_TOKEN=... CF_ACCOUNT=... CF_D1=... python tools/recrawl_sites.py [--limit N]
"""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import feed  # noqa: E402  (D1 client from the environment)
from fetch import http, parse_site, robots, sitemap_count  # noqa: E402
from problems import is_placeholder  # noqa: E402

THREADS = 16
TIMEOUT = 15
SOCIAL_HOSTS = feed.SOCIAL_HOSTS


def socials_in(html_text, final_url):
    found = {}
    low = html_text.lower()
    for host, name in SOCIAL_HOSTS.items():
        i = low.find(host)
        if i < 0:
            continue
        start = low.rfind('http', max(0, i - 120), i)
        if start < 0:
            continue
        end = low.find('"', i)
        if end < 0:
            end = low.find("'", i)
        if end > i:
            link = html_text[start:end].strip().rstrip('/')
            if len(link) < 200:
                found[name] = link
    return found


def audit(site):
    """Re-fetch and re-parse one stored site. Returns (dot, row dict or None, error)."""
    base = 'https://' + site['domain']
    got = http(base, timeout=TIMEOUT)
    if got['status'] == 0:
        got = http('http://' + site['domain'], timeout=TIMEOUT)
    if got['status'] == 0:
        return site['dot'], None, got.get('err') or 'unreachable'
    s = parse_site(got)
    if got['status'] >= 400 or not s['text'].strip():
        return site['dot'], None, 'http %s with no text' % got['status']
    root = s['final_url'].rstrip('/')
    rb = robots(root)
    sm = sitemap_count(root)
    blocked = ('noindex' in s['meta_robots']) or ('noindex' in s['x_robots']) or rb['disallow_all']
    socials = socials_in(s['text'] + ' ' + s.get('title', ''), s['final_url'])
    return site['dot'], {
        'http': s['status'], 'final_url': s['final_url'], 'https': 1 if s['https'] else 0,
        'title': s['title'], 'title_len': s['title_len'], 'meta_desc': s['meta_desc'],
        'h1_count': s['h1_count'], 'words': s['words'], 'meta_robots': s['meta_robots'],
        'x_robots': s['x_robots'], 'robots_http': rb['http'],
        'robots_disallow_all': 1 if rb['disallow_all'] else 0,
        'robots_sitemap': 1 if rb['sitemap'] else 0, 'sitemap_urls': sm[1],
        'indexability': 'blocked' if blocked else 'allowed',
        'index_reason': ('meta robots noindex' if 'noindex' in s['meta_robots']
                         else 'x-robots-tag noindex' if 'noindex' in s['x_robots']
                         else 'robots.txt disallow /' if rb['disallow_all'] else 'no blocking signal'),
        'socials': ','.join(f'{k}:{v}' for k, v in socials.items()),
        'viewport': 1 if s['viewport'] else 0, 'canonical': 1 if s['canonical'] else 0,
        'jsonld': s['jsonld'], 'wordpress': 1 if s['wordpress'] else 0,
        'bytes': s['bytes'], 'ms': s['ms'],
    }, None


def main():
    limit = None
    for i, a in enumerate(sys.argv):
        if a == '--limit' and i + 1 < len(sys.argv):
            limit = int(sys.argv[i + 1])
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    feed.ensure_deferred_table()

    sites = feed.d1('SELECT dot, domain FROM sites WHERE domain IS NOT NULL ORDER BY dot')
    if limit:
        sites = sites[:limit]
    print('re-auditing %d sites' % len(sites))
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=THREADS) as ex:
        results = list(ex.map(audit, sites))
    ok = [(d, r) for d, r, e in results if r]
    failed = [(d, e) for d, r, e in results if not r]
    print('fetched %d, kept previous audit for %d in %.0fs' % (len(ok), len(failed), time.time() - t0))
    for d, e in failed[:20]:
        print('  failed %s: %s' % (d, e))

    ms = sorted(r['ms'] for _, r in ok)
    by = sorted(r['bytes'] for _, r in ok)
    if ms:
        pct = lambda a, p: a[min(len(a) - 1, int(len(a) * p))]
        print('load ms p50=%d p90=%d | bytes p50=%d p90=%d' % (
            pct(ms, .5), pct(ms, .9), pct(by, .5), pct(by, .9)))

    updated = 0
    for part in feed.chunks(ok, 20):
        for dot, r in part:
            feed.d1(
                'UPDATE sites SET http={http}, final_url={final_url}, https={https}, title={title}, '
                'title_len={title_len}, meta_desc={meta_desc}, h1_count={h1_count}, words={words}, '
                'meta_robots={meta_robots}, x_robots={x_robots}, robots_http={robots_http}, '
                'robots_disallow_all={robots_disallow_all}, robots_sitemap={robots_sitemap}, '
                'sitemap_urls={sitemap_urls}, indexability={indexability}, index_reason={index_reason}, '
                'checked_at={checked_at}, socials={socials}, viewport={viewport}, canonical={canonical}, '
                'jsonld={jsonld}, wordpress={wordpress}, bytes={bytes}, ms={ms} WHERE dot={dot}'.format(
                    http=feed.q(r['http']), final_url=feed.q(r['final_url']), https=feed.q(r['https']),
                    title=feed.q(r['title']), title_len=feed.q(r['title_len']),
                    meta_desc=feed.q(r['meta_desc']), h1_count=feed.q(r['h1_count']),
                    words=feed.q(r['words']), meta_robots=feed.q(r['meta_robots']),
                    x_robots=feed.q(r['x_robots']), robots_http=feed.q(r['robots_http']),
                    robots_disallow_all=feed.q(r['robots_disallow_all']),
                    robots_sitemap=feed.q(r['robots_sitemap']), sitemap_urls=feed.q(r['sitemap_urls']),
                    indexability=feed.q(r['indexability']), index_reason=feed.q(r['index_reason']),
                    checked_at=feed.q(now), socials=feed.q(r['socials']), viewport=feed.q(r['viewport']),
                    canonical=feed.q(r['canonical']), jsonld=feed.q(r['jsonld']),
                    wordpress=feed.q(r['wordpress']), bytes=feed.q(r['bytes']), ms=feed.q(r['ms']),
                    dot=feed.q(dot)))
            updated += 1
        feed.rebuild_problems([dot for dot, _ in part], now)
        print('  updated %d/%d' % (updated, len(ok)))
    print(feed.refresh_problem_counts(now))
    print('done in %.0fs, %d site rows updated' % (time.time() - t0, updated))


if __name__ == '__main__':
    main()
