# carrier-radar

Free-only enrichment over the FMCSA carrier census. No paid API, no key, no account.

## What it does

For every new USDOT number (measured: 2,900-3,100 a week), it collects:

- **Company record** from the FMCSA Company Census File (`az4n-8mr2`, refreshed daily).
- **Email class**: consumer provider or own domain.
- **Website**: found by name, using generated domain candidates and RDAP, so no search API is needed.
- **Indexability**: allowed or blocked, from `robots.txt` and the page's own robots meta / `X-Robots-Tag`.
- **Domain availability**: the main name, the abbreviation, and the clean `.com` where the live domain has a hyphen, a prefix or extra characters.
- **Duplicate names** inside the FMCSA census itself.

## Pieces

| Path | Role |
| --- | --- |
| `pipeline/normalize.py` | name to domain candidates, free-mail detection |
| `pipeline/fetch.py` | HTTP, RDAP, robots.txt, page parsing |
| `pipeline/run_batch.py` | stages: `domains`, `dupes`, `gleif`, `osm` |
| `schema.sql` | Cloudflare D1 schema |
| `worker.js` | Worker: dashboard API + 15-minute cron that pulls the daily delta |
| `wrangler.toml` | deploy config |
| `dashboard/` | the Instinct File page (React, `@instinct/files`) |

## Run

```bash
python3 pipeline/run_batch.py domains   # RDAP + site fetch + indexability
python3 pipeline/run_batch.py dupes     # duplicate names inside FMCSA
```

## Deploy to Cloudflare (free plan)

```bash
wrangler d1 create carrier_radar          # put the id in wrangler.toml
wrangler d1 execute carrier_radar --file=schema.sql --remote
wrangler deploy
```

Cron Triggers are free (5 per account). The Worker's cron only reads the source's
`rowsUpdatedAt` and pulls the delta when it changed; the crawling stays off-Worker
because the free plan allows 10 ms CPU and 50 subrequests per invocation.

## Measured limits

See `NOTES.md`.
