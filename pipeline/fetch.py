"""Free HTTP helpers: no API keys, no paid services."""
import json, socket, urllib.request, urllib.error, re, html

UA = 'carrier-radar/0.1 (free carrier audit; respectful crawler)'

def http(url, timeout=15, maxbytes=400000, headers=None):
    """One request. `ms` is the wall time to first byte plus the body read, and `bytes` the
    bytes actually read (capped at maxbytes), so a page's weight and speed are measured rather
    than guessed."""
    t0 = _time.monotonic()
    hdrs = {'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*'}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read(maxbytes)
            body = raw.decode('utf-8', 'replace')
            return {'status': getattr(r, 'status', 200), 'url': r.geturl(), 'headers': dict(r.headers),
                    'body': body, 'bytes': len(raw), 'ms': int((_time.monotonic() - t0) * 1000)}
    except urllib.error.HTTPError as e:
        return {'status': e.code, 'url': url, 'headers': dict(e.headers or {}), 'body': '',
                'bytes': 0, 'ms': int((_time.monotonic() - t0) * 1000)}
    except Exception as e:
        return {'status': 0, 'url': url, 'headers': {}, 'body': '',
                'bytes': 0, 'ms': int((_time.monotonic() - t0) * 1000), 'err': type(e).__name__}

import time as _time

def rdap(domain, timeout=15, tries=2):
    """Registered or available. .com goes straight to Verisign's own RDAP (fast, no
    redirector throttling); other TLDs fall back to the rdap.org bootstrap. 404 = free."""
    if domain.endswith('.com'):
        url = 'https://rdap.verisign.com/com/v1/domain/' + domain
    else:
        url = 'https://rdap.org/domain/' + domain
    for i in range(tries):
        r = http(url, timeout=timeout, maxbytes=20000)
        st = r['status']
        if st == 200: return 'registered'
        if st == 404: return 'available'
        if st in (0, 429, 503):
            _time.sleep(0.6 * (i + 1))
            continue
        return 'unknown(%s)' % st
    return 'throttled'

def resolves(domain):
    try:
        socket.setdefaulttimeout(5)
        socket.getaddrinfo(domain, None)
        return True
    except Exception:
        return False

def text_of(body):
    b = re.sub(r'<(script|style|noscript)[^>]*>.*?</\1>', ' ', body, flags=re.S | re.I)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', b))).strip()

def parse_site(r):
    head = r['body'][:250000]
    t = re.search(r'<title[^>]*>(.*?)</title>', head, re.S | re.I)
    # Either attribute order: a lot of themes write content before name, and the old pattern
    # read those pages as having no description at all.
    d = re.search(r'<meta[^>]+name=["\']description["\'][^>]*content=["\'](.*?)["\']', head, re.S | re.I)
    if not d:
        for tag in re.finditer(r'<meta\b[^>]*>', head, re.I):
            if re.search(r'name\s*=\s*["\']description["\']', tag.group(0), re.I):
                d = re.search(r'content\s*=\s*["\'](.*?)["\']', tag.group(0), re.S | re.I)
                if d:
                    break
    robots_meta = re.search(r'<meta[^>]+name=["\'](?:robots|googlebot)["\'][^>]*content=["\']([^"\']+)', head, re.I)
    h1 = re.findall(r'<h1[^>]*>(.*?)</h1>', head, re.S | re.I)
    xr = ''
    for k, v in r['headers'].items():
        if k.lower() == 'x-robots-tag': xr = v
    return {
        'status': r['status'], 'final_url': r['url'],
        'https': r['url'].startswith('https'),
        'title': html.unescape(t.group(1)).strip() if t else '',
        'title_len': len(html.unescape(t.group(1)).strip()) if t else 0,
        'meta_desc': html.unescape(d.group(1)).strip() if d else '',
        'h1_count': len(h1),
        'viewport': 'name="viewport"' in head or "name='viewport'" in head,
        'meta_robots': (robots_meta.group(1).strip().lower() if robots_meta else ''),
        'x_robots': xr.lower(),
        'canonical': bool(re.search(r'rel=["\']canonical["\']', head, re.I)),
        'jsonld': head.lower().count('application/ld+json'),
        'wordpress': 'wp-content' in head or 'wp-json' in head,
        'words': len(text_of(head).split()),
        'text': text_of(head)[:20000],
        'bytes': r.get('bytes') or 0,
        'ms': r.get('ms') or 0,
    }

def robots(base):
    r = http(base.rstrip('/') + '/robots.txt', timeout=5, maxbytes=60000)
    txt = r['body'] or ''
    blocked_all = False
    cur = None
    for line in txt.splitlines():
        line = line.split('#')[0].strip()
        if not line or ':' not in line: continue
        k, v = line.split(':', 1)
        k = k.strip().lower(); v = v.strip()
        if k == 'user-agent': cur = v.lower()
        elif k == 'disallow' and cur == '*' and v == '/': blocked_all = True
    return {'http': r['status'], 'disallow_all': blocked_all,
            'sitemap': bool(re.search(r'(?mi)^sitemap:', txt)), 'len': len(txt)}

def sitemap_count(base):
    r = http(base.rstrip('/') + '/sitemap.xml', timeout=5, maxbytes=200000)
    return r['status'], len(re.findall(r'<loc>', r['body'] or ''))
