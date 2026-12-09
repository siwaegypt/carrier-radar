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
