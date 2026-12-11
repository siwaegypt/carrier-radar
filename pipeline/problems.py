"""The shared problems a crawled carrier site shows, derived only from what the audit stores.

Each problem is a claim we can defend from a column the crawl actually wrote, and each one
carries the evidence that put the site in it, so a campaign row can be checked against the
page. Nothing is inferred from a proxy. A check the crawl does not make (load time, page
weight, broken links, mobile viewport) is absent by design: it is not reported as a pass and
it does not appear as a problem.
"""
import re

# A placeholder page is not a thin page: the site is a parking/coming-soon page, which is a
# different thing to say to its owner. Detected from the stored title only, so the claim is
# literally what the page said when it was fetched.
PLACEHOLDER_TITLE = re.compile(
    r'coming soon|parked|under construction|future home|default (web )?page|'
    r'welcome to (nginx|apache|iis)|domain (is )?for sale|premium domain|'
    r'this domain|placeholder|expired|suspended|account suspended|'
    r'website is (being )?(built|created|updated)|my new website|site not (found|published)',
    re.I,
)

# Below this, the text we got from the HTML is too little to call a page. Counted on the
# fetched HTML with scripts and styles removed, so a JavaScript-rendered site can look thin
# to us: the evidence line carries the number so the claim can be checked.
THIN_WORDS = 150

# The site problems, ranked in the panel by how many sites have them.
PROBLEMS = [
    ('placeholder', 'موقع تحت الإنشاء أو صفحة محجوزة'),
    ('no_meta_desc', 'من غير وصف (meta description)'),
    ('no_sitemap', 'من غير خريطة موقع (sitemap)'),
    ('no_h1', 'من غير عنوان H1'),
    ('thin', 'محتوى قليل جدًا'),
    ('no_https', 'من غير HTTPS'),
    ('no_title', 'من غير عنوان صفحة'),
    ('no_viewport', 'من غير viewport للموبايل'),
    ('no_canonical', 'من غير canonical'),
    ('no_schema', 'من غير schema.org'),
    ('slow_load', 'تحميل بطيء (٣ ثواني أو أكتر)'),
    ('heavy_page', 'صفحة تقيلة (٤٠٠ كيلو أو أكتر)'),
]

# The five below come from the re-crawl columns. A site whose row predates them has NULL there,
# which means "never measured", not "missing": those are skipped rather than claimed.
SLOW_MS = 3000
HEAVY_BYTES = 400000

# Indexability is its own grouping, not a field on a card: what Google may do with the site
# is a different pitch from a content problem. Three states, and every site lands in exactly
# one of them.
INDEX_STATES = [
    ('index_allowed', 'جوجل مسموح لها بالفهرسة'),
    ('index_blocked', 'الفهرسة ممنوعة'),
    ('index_unclear', 'إشارات الفهرسة ناقصة أو متعارضة'),
]

ALL_KEYS = [k for k, _ in PROBLEMS] + [k for k, _ in INDEX_STATES]
PROBLEM_LABEL = dict(PROBLEMS + INDEX_STATES)


def is_placeholder(title):
    return bool(PLACEHOLDER_TITLE.search((title or '').strip()))


def _tokens(value):
    return [t.strip() for t in (value or '').lower().split(',') if t.strip()]


def index_state(s):
    """(state, evidence) for one row of the sites table.

    Only signals the audit actually reads: the page's meta robots, the response's
    X-Robots-Tag, and whether robots.txt blocks every crawler. 'unclear' is for a page that
    asks to be indexed while robots.txt blocks the crawler, and for a site whose robots.txt
    could not be read at all: in both cases the stored signals do not settle the question."""
    meta = _tokens(s.get('meta_robots'))
    header = _tokens(s.get('x_robots'))
    meta_noindex = 'noindex' in meta or 'none' in meta
    meta_index = 'index' in meta and not meta_noindex
    disallow_all = bool(int(s.get('robots_disallow_all') or 0))
    robots_http = str(s.get('robots_http'))
    blocked_by = []
    if meta_noindex:
        blocked_by.append('the page sends <meta name="robots" content="noindex">')
    if 'noindex' in header:
        blocked_by.append('the response header carries X-Robots-Tag: noindex')
    if disallow_all:
        blocked_by.append('robots.txt has "User-agent: * / Disallow: /"')

    if blocked_by and meta_index:
        return 'index_unclear', ('robots.txt blocks every crawler while the page meta asks to be '
                                 'indexed (%s)' % '; '.join(blocked_by))
    if blocked_by:
        return 'index_blocked', '; '.join(blocked_by)
    if robots_http == '0':
        return 'index_unclear', ('robots.txt could not be read, so the site\'s crawler rules are '
                                 'unknown; the page itself carries no noindex')
    return 'index_allowed', 'no noindex in the page or its headers, and robots.txt does not block every crawler'


def classify(s):
    """[(problem, evidence)] for one row of the sites table.

    Evidence is English and factual: it may be pasted into a message to the site's owner,
    and it has to be checkable against the page.
    """
    out = []
    title = (s.get('title') or '').strip()
    desc = (s.get('meta_desc') or '').strip()
    words = int(s.get('words') or 0)
    h1 = int(s.get('h1_count') or 0)
    placeholder = is_placeholder(title)

    if placeholder:
        out.append(('placeholder', 'the page title is "%s" and the page carries %d words of text'
                    % (title[:80], words)))
    if not title:
        out.append(('no_title', 'the page has no <title> element'))
    if not desc:
        out.append(('no_meta_desc', 'no <meta name="description"> in the page head'))
    if not int(s.get('robots_sitemap') or 0) and not int(s.get('sitemap_urls') or 0):
        out.append(('no_sitemap', 'robots.txt declares no sitemap and /sitemap.xml returned no entries'))
    if h1 == 0:
        out.append(('no_h1', 'no <h1> element in the page HTML'))
    if words < THIN_WORDS and not placeholder:
        out.append(('thin', '%d words of text in the HTML we fetched (JavaScript not run)' % words))
    if str(s.get('https')) == '0':
        out.append(('no_https', 'served over http:// and did not redirect to https (%s)'
                    % (s.get('final_url') or s.get('domain') or '')))
    if s.get('viewport') is not None and not int(s.get('viewport') or 0):
        out.append(('no_viewport', 'no <meta name="viewport"> in the page head'))
    if s.get('canonical') is not None and not int(s.get('canonical') or 0):
        out.append(('no_canonical', 'no rel="canonical" link in the page head'))
    if s.get('jsonld') is not None and int(s.get('jsonld') or 0) == 0:
        out.append(('no_schema', 'no application/ld+json block in the page HTML'))
    if s.get('ms') is not None and int(s.get('ms') or 0) >= SLOW_MS:
        out.append(('slow_load', 'the page took %d ms to fetch from our crawler' % int(s['ms'])))
    if s.get('bytes') is not None and int(s.get('bytes') or 0) >= HEAVY_BYTES:
        out.append(('heavy_page', 'we read %d bytes before our read cap, so the page is at least that'
                    % int(s['bytes'])))
    state, evidence = index_state(s)
    out.append((state, evidence))
    return out
