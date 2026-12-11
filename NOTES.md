# Measured throughput (9 Dec 2026, 40-carrier batch)

Everything below is a stopwatch reading from a real run, not an estimate.

| Stage | Volume measured | Time | Rate | What binds it |
| --- | --- | --- | --- | --- |
| FMCSA census delta | 40 rows, 2 queries | 11.5 s | - | Socrata query latency (~1 s/query) |
| FMCSA bulk pull | 50,000 rows (5.5 MB) | 7.0 s | 7,100 rows/s | Socrata page size, not us |
| Domain availability (RDAP) | 210 checks | 3.5 s | 60 checks/s | Verisign RDAP politeness. Via the rdap.org redirector at 14 threads, 183 of 210 were throttled - go direct to the registry |
| Site fetch + parse | 95 domains | 40.2 s | 2.4 sites/s | Target web servers, at 5 threads |
| Duplicate names via SoQL | 40 queries | 42.0 s | 0.95 queries/s | Socrata ~6 s per query. Fix: one local name index, 45 requests once a week |
| GLEIF | 40 queries | 71.8 s | 0.56/s | Our own 1.05 s sleep to respect 60/min |
| OSM / Nominatim | 40 queries | 58.0 s | 0.69/s | Nominatim's 1 request/second policy |

## End to end for 2,900 carriers a week

- 2,900 carriers x 5.3 domain candidates = 15,400 RDAP checks -> 4 minutes
- ~2.4 registered candidates per carrier = 7,000 site fetches -> 48 minutes at the measured 2.4/s
- duplicate names from a local index -> ~5 minutes once a week, seconds per batch
- **total ~1 hour a week, ~1.2 s per carrier.** A daily slice of ~415 carriers is about 9 minutes.

Keeping GLEIF and OSM would add ~156 minutes a week for zero usable output (see below).

## Free speed-ups

1. Fetch sites at 20-30 threads instead of 5 (the limit is the target server; keep one connection per host).
2. Cache RDAP forever for registered domains; re-check only the "available" ones monthly.
3. Replace per-carrier SoQL duplicate queries with the local name index.
4. Drop GLEIF and OSM: measured zero yield.

## What the free sources actually returned

- **GLEIF**: 5 raw hits of 40, of which 4 matched the literal strings "LLC"/"INC" and 2 were different companies. Effective coverage 0 of 40. Not usable for small US carriers.
- **OSM / Nominatim**: 0 matches of 40. (The Google Maps tool found 1 of 20 in the earlier sample, for reference.)
- **Indexability**: 11 carriers had a site found by name; 9 allow indexing, 2 block it (crosslinetrucking.com, globalroutesupplychain.com).
- **Domains**: 38 of 40 have at least one available .com among the generated candidates. None of the 11 carriers with a live site had a clean .com variant free.
- **Duplicate names**: 17 of 40 have a near-duplicate name inside FMCSA (85 matches at ratio >= 0.82).

## Daily trigger

`rowsUpdatedAt` for `az4n-8mr2` read 2026-12-09T06:56:16Z today, and the file carried records dated 2026-12-08.
FMCSA documents daily posting from a 24-hour-old database, usually by 12:00 ET.

Design: Cron Trigger every 15 minutes (free plan allows 5 per account). The Worker reads the
metadata field (1 subrequest) and only pulls the delta when it changed, then upserts into D1.
Worst case delay between the source changing and our rows landing: **15 minutes + ~10 seconds**.

# Site problems panel (11 Dec 2026)

Counts are from the stored audit of the 470 crawled sites, not from a new crawl.

| Problem | Sites | Of 470 | Of them placeholders |
| --- | --- | --- | --- |
| no meta description | 206 | 43.8% | 48 |
| no sitemap | 172 | 36.6% | 48 |
| no h1 | 119 | 25.3% | 1 |
| thin text (<150 words) | 107 | 22.8% | 0 (placeholders excluded) |
| blocked indexing | 61 | 13.0% | 43 |
| placeholder page | 50 | 10.6% | - |
| plain http only | 22 | 4.7% | 5 |
| no title | 7 | 1.5% | 0 |

Validation done by re-fetching a random sample of each class (16-22 sites per class):

- no sitemap: a sitemap was found for 1 of 16 (a large carrier with /sitemap.xml). The claim
  holds for the other 15.
- no meta description: 2 of 22 had a description the crawl's regex missed (it requires
  `name` before `content`). Expect the stored count to be a few percent high until the parser
  is widened and the pages re-fetched.
- no h1: 3 of 22 showed an h1 on re-fetch. Pages change; `checked_at` is on every row.
- thin text: the <50-word class is almost entirely "Coming Soon" / parked pages, which is why
  placeholders are their own category and are excluded from thin.
- http status: three sites stored status 1 and return 200 on re-fetch. That is a crawler
  artifact, not a site problem, so no "site down" category exists.

Query cost, measured with D1's own meta.rows_read:

| Query | Rows read |
| --- | --- |
| counters (problem_counts + summary) | 9 |
| one category page of 51 rows | 825 |
| sheet, one category (206 rows) | 825 |
| sheet, all problems (744 rows) | 2,976 |

A full rebuild reads every site row once (470 now) and writes one row per (site, problem).
That grows with the sites table; if it ever matters, classify only the DOT numbers a run wrote
(the feed already passes them) instead of the whole table.

## Indexability grouping (11 Dec 2026)

| State | Sites | Evidence stored |
| --- | --- | --- |
| allowed | 377 | no noindex in page or headers, robots.txt does not block every crawler |
| blocked | 58 | meta robots noindex, X-Robots-Tag noindex, or robots.txt Disallow: / |
| unclear | 35 | 32 with robots.txt unreadable, 3 where robots.txt blocks every crawler while the page meta asks to be indexed |

The three sum to 470, so every site is in exactly one state. `index_allowed` is a state, not a
problem, and is shown in its own section rather than in the problem ranking.

## Publishing during a run

`write()` inserts carriers in batches of 25 and calls `rebuild_problems` for each batch right
after, so the panel's counts and lists grow while the feed is still working. A DOT only becomes
visible once its carrier row exists, so a category never shows a half-written row. The failure
mode of an interrupted batch is a DOT missing from a category until the next run rebuilds it,
never a wrong evidence line.

## Re-crawl of 470 sites (11 Dec 2026)

470 sites, 466 re-audited, 4 kept their previous audit (3 answered 403 with no page text, 1 would
not connect). Wall time 2 minutes 52 seconds on one free runner at 16 threads.

| Measure | Value |
| --- | --- |
| Load time from the runner | p50 396 ms, p90 1,424 ms, max 5,095 ms |
| Page weight read | p50 86 KB, p90 400 KB (our read cap) |

Counts after the re-crawl (before in brackets): no schema.org 257, no meta description 198 (206),
no canonical 195, no sitemap 155 (172), no h1 118 (119), thin 109 (107), placeholder 50,
heavy page 50, no viewport 28, plain http 22, no title 14 (7), slow load 6.
Indexability: allowed 406, blocked 61, unclear 3 (was 35 - most of that was robots.txt reads that
failed on the first pass and succeeded on this one).

Two caveats that belong with these numbers: page weight is capped at 400 KB per page, so "heavy"
means "at least 400 KB"; load time is measured from a GitHub runner in westus3, not from the
carrier's own customers.

## Two defects found while verifying (11 Dec 2026)

- The problems view defined `card()`, which shadowed the carrier list's `card()`: the carrier list
  rendered empty from the indexability deploy until it was caught here. Renamed to `problemCard`.
- `feed.py`'s sites INSERT was given six new columns before its values list had them. Caught by
  counting columns against value expressions; the daily feed would have failed on its next run.
