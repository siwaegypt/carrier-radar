# carrier-radar

Free-only enrichment for new US trucking companies (USDOT numbers) from the public FMCSA
Company Census File, plus a password-gated dashboard on Cloudflare Workers and D1.

Nothing here bills: no paid API, no API key, no account signup, no scraper around Google or
Facebook. Every source is public and keyless.

## What runs

| Piece | Where | What it does |
| --- | --- | --- |
| `feed.py` | GitHub Actions, daily 07:30 UTC | pulls the last 7 days of registrations, enriches the ones never seen, writes D1 |
| `worker.js` | Cloudflare Worker | password gate, dashboard, paged JSON API, last-modified heartbeat |
| `pipeline/` | imported by `feed.py` | domain candidates, RDAP, site fetch, robots, sitemap, name similarity, site problems |

### The feed, per run

1. Rolling 7-day window from the census API (`add_date >= today - 7`). A rolling window, not
   "newer than the newest I have", because a registration keeps appearing for a day or two
   after its own `add_date`; a strict filter drops those silently.
2. Ask D1 which DOT numbers in that window are already enriched. Only the rest get the work.
3. Per carrier: free-or-own email, up to 10 domain candidates from the legal and DBA names,
   RDAP on each, fetch the registered ones, accept a site only when the phone, the city or
   the name tokens appear on it, then audit it (title, description, h1, words, robots.txt,
   sitemap, noindex signals) and take the social links it points to.
4. Near-duplicate names inside FMCSA: SoQL by name prefix, then similarity >= 0.82.
5. Write carriers, sites, domains and duplicates, then recompute the one-row `summary` table.
6. Reclassify the shared site problems for the DOT numbers just written (`pipeline/problems.py`),
   from the columns the audit already stored, and refresh the per-problem counters.

### Shared site problems

Every crawled site is classified into the problems the audit can actually prove: a placeholder
page, no `<title>`, no meta description, no sitemap, no `<h1>`, thin text, plain http. `site_problems`
holds one row per (site, problem) with the evidence that put it there, `problem_counts` the
counters the panel reads.

The re-crawl columns (mobile viewport, canonical, schema.org, page weight, load time) are claimed
the same way: a site whose row predates them has NULL there and is skipped, never reported as
missing something nobody measured.

Indexability is its own three-way grouping, not a field on a card: `index_allowed`,
`index_blocked`, and `index_unclear` (robots.txt unreadable, or a page that asks to be indexed
while robots.txt blocks every crawler). Every site lands in exactly one of the three.

- The dashboard has a second view at `/problems`; one category opens at `/problems/<key>`, and
  its sheet is `/problems/<key>.csv` (all rows: `/problems/all.csv`). The keys are stable across
  feed runs.
- A grouping of several problems: `/problems?problems=no_h1,no_meta_desc&mode=all` (every listed
  problem) or `mode=any` (at least one); its sheet is `/problems/group.csv?problems=...&mode=...`.
- The feed publishes per batch: after each 25 carriers land, their problem rows and the counters
  are rewritten, so the panel fills in while a long run is still working. A category with no
  members shows at zero instead of disappearing.
- No site is fetched again to classify it, and nothing is inferred from a proxy.
- Not measured, so not reported: load time, page weight, broken links, and mobile viewport
  (`parse_site` computes `viewport` but no column stores it). Those need a re-crawl.
- `tools/rebuild_problems.py` recomputes both tables from the stored audit; the daily feed keeps
  them current on its own.

## Outreach state

`outreach` is one row per DOT holding where a carrier stands: selected (with its date), contacted
date, follow-up 1, 2 and 3 each with its own date, an outcome (client, interested, not interested,
no answer, other) and a note. The stage shown in the UI is derived, never stored.

- It is his data and it lives in its own table. The feed only ever inserts carriers and sites, and
  `tools/recrawl_sites.py` only updates `sites`, so neither can overwrite or wipe it.
- The only writer is `POST /api/outreach` from the dashboard (behind the password gate, same-origin
  only, dates validated, outcome from a fixed list).
- Editable inline from the carrier list and from every problem list, filterable by stage, and
  carried into every sheet as stage, selected, selected_at, contacted_at, followup1_at,
  followup2_at, followup3_at, outcome and note.
- Tracker only: nothing here sends, schedules or sets up a campaign.

## Re-crawling the stored sites

`tools/recrawl_sites.py` (workflow `recrawl.yml`, manual dispatch) re-fetches every stored site,
updates its `sites` row with the full audit plus viewport, canonical, schema.org, bytes and ms,
then republishes that batch's problems. A site it cannot fetch keeps its previous audit instead of
being overwritten with empties. It never touches carriers, domains, duplicate names or outreach.

## What is deliberately not here

- Map presence: OSM/Nominatim returned 0 matches in 40 carriers, so it is not built.
- Indexing: robots.txt and page meta only. Whether Google actually indexed a page cannot be
  checked without paid access.
- Social pages for carriers with no website: nothing to read them from.
- Duplicate names outside FMCSA (Google, Facebook): not free at this volume.
- History: the census file has 4.5M rows. This only ever reads a rolling window.

## Limits that shape the design

Cloudflare free plan: Worker 100k requests/day, 10 ms CPU, 50 subrequests per invocation;
D1 5 GB storage, 100k rows written/day, 5M rows read/day, per account and shared with every
other database on it.

- The crawl cannot run in the Worker. It runs on free GitHub Actions runners.
- A page view reads 1 summary row plus at most 50 carrier rows, through indexed, filtered,
  keyset-paged queries. It never counts or scans the carriers table.
- One carrier costs about 8.6 written rows (carrier, ~5 domains, ~2 duplicates, a site).
  At 3,460 registrations a week that is about 30,000 writes a week.

## Files

- `feed.py` daily feed (Actions entry point)
- `schema.sql` fresh D1 schema; `migrate.sql` adds the feed columns to an older database
- `worker.js`, `dashboard/index.html`, `dashboard/gate.html` the Worker and its two pages
  (`dashboard_html.js` and `gate_html.js` are generated from them)
- `pipeline/normalize.py` name to domain candidates; `pipeline/fetch.py` HTTP, RDAP, parsing
- `deploy/load_d1.py` one-off loader for a seed batch

## The carried-over cohort

A run enriches at most `MAX_PER_RUN` carriers. Anything it could not reach is written to the
`deferred` table as a bare DOT number, and the next run fetches those DOT numbers from the census
by number and enriches them **first**, before anything from the new rolling window. Without this a
row whose `add_date` ages out of the seven-day window would never be enriched. A deferred DOT that
the census stops returning is retried for three runs and then dropped, and the run log says how
many were dropped. Each run prints `deferred in`, `deferred out` and the full remaining DOT list,
so a run can be checked against the exact cohort rather than against counters going up.

## Running the feed by hand

Before dispatching by hand, check that no scheduled run is queued or in progress
(`gh run list --workflow=ingest.yml`): GitHub delays and sometimes drops scheduled runs, and a
manual dispatch next to one means two runs touching the same rows. The workflow's concurrency
group serialises them rather than running them in parallel, but do not stack them anyway.

```
CF_TOKEN=... CF_ACCOUNT=... CF_D1=... python feed.py            # full window
CF_TOKEN=... CF_ACCOUNT=... CF_D1=... python feed.py --limit 5  # small test
```

`CF_TOKEN` needs D1 edit on that one account and nothing else.
