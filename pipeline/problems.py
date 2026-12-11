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

PROBLEMS = [
    ('placeholder', 'موقع تحت الإنشاء أو صفحة محجوزة'),
    ('no_meta_desc', 'من غير وصف (meta description)'),
    ('no_sitemap', 'من غير خريطة موقع (sitemap)'),
    ('no_h1', 'من غير عنوان H1'),
    ('noindex', 'الفهرسة ممنوعة'),
    ('thin', 'محتوى قليل جدًا'),
    ('no_https', 'من غير HTTPS'),
    ('no_title', 'من غير عنوان صفحة'),
]
PROBLEM_LABEL = dict(PROBLEMS)


def is_placeholder(title):
    return bool(PLACEHOLDER_TITLE.search((title or '').strip()))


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
    if str(s.get('indexability')) == 'blocked':
        out.append(('noindex', 'blocked from indexing: %s' % (s.get('index_reason') or 'no reason recorded')))
    if not int(s.get('robots_sitemap') or 0) and not int(s.get('sitemap_urls') or 0):
        out.append(('no_sitemap', 'robots.txt declares no sitemap and /sitemap.xml returned no entries'))
    if h1 == 0:
        out.append(('no_h1', 'no <h1> element in the page HTML'))
    if words < THIN_WORDS and not placeholder:
        out.append(('thin', '%d words of text in the HTML we fetched (JavaScript not run)' % words))
    if str(s.get('https')) == '0':
        out.append(('no_https', 'served over http:// and did not redirect to https (%s)'
                    % (s.get('final_url') or s.get('domain') or '')))
    return out
