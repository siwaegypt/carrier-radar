-- Cloudflare D1 schema for carrier-radar.
-- Free plan: 5 GB storage, 100k rows written a day, 5M rows read a day (per account).

CREATE TABLE IF NOT EXISTS carriers (
  dot            TEXT PRIMARY KEY,
  legal_name     TEXT NOT NULL,
  dba_name       TEXT,
  city           TEXT, state TEXT, zip TEXT,
  phone TEXT, cell TEXT, email TEXT,
  email_kind     TEXT,            -- 'free' | 'own' | 'none'
  email_domain   TEXT,
  add_date       TEXT,            -- YYYYMMDD from FMCSA ADD_DATE
  power_units    TEXT, drivers TEXT,
  status_code    TEXT,
  first_seen     TEXT,
  updated_at     TEXT,
  enriched_at    TEXT             -- set when the feed finished the enrichment for this DOT
);
CREATE INDEX IF NOT EXISTS idx_carriers_state ON carriers(state);
CREATE INDEX IF NOT EXISTS idx_carriers_add   ON carriers(add_date);
CREATE INDEX IF NOT EXISTS idx_carriers_name  ON carriers(legal_name);
CREATE INDEX IF NOT EXISTS idx_carriers_mail  ON carriers(email_kind);

CREATE TABLE IF NOT EXISTS sites (
  dot TEXT PRIMARY KEY,
  domain TEXT, found_by TEXT,
  http INTEGER, final_url TEXT, https INTEGER,
  title TEXT, title_len INTEGER, meta_desc TEXT,
  h1_count INTEGER, words INTEGER,
  meta_robots TEXT, x_robots TEXT,
  robots_http INTEGER, robots_disallow_all INTEGER, robots_sitemap INTEGER,
  sitemap_urls INTEGER,
  indexability TEXT,              -- 'allowed' | 'blocked'
  index_reason TEXT,
  checked_at TEXT,
  socials TEXT                    -- 'facebook:https://...,instagram:https://...'
);
CREATE INDEX IF NOT EXISTS idx_sites_index ON sites(indexability);

CREATE TABLE IF NOT EXISTS domains (
  dot TEXT, domain TEXT, kind TEXT, rdap TEXT, checked_at TEXT,
  PRIMARY KEY (dot, domain)
);
CREATE INDEX IF NOT EXISTS idx_domains_avail ON domains(rdap);

CREATE TABLE IF NOT EXISTS name_dupes (
  dot TEXT, other_dot TEXT, other_name TEXT, other_city TEXT, other_state TEXT, ratio REAL,
  PRIMARY KEY (dot, other_dot)
);

-- one row per poll so the daily trigger can prove when the source changed
CREATE TABLE IF NOT EXISTS source_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rows_updated_at INTEGER,
  last_run_at TEXT,
  last_delta_count INTEGER
);

-- exactly one row: the counters the dashboard header shows. Read instead of counting
-- the carriers table on every page view, which is what a 5M row-read day punishes.
CREATE TABLE IF NOT EXISTS summary (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  carriers INTEGER, with_site INTEGER, free_email INTEGER, available_domains INTEGER,
  with_dupes INTEGER, blocked INTEGER, with_socials INTEGER,
  states TEXT, updated_at TEXT
);

-- The shared problems across crawled sites, one row per (site, problem), derived only from
-- the columns above. See pipeline/problems.py and migrate_problems.sql.
CREATE TABLE IF NOT EXISTS site_problems (
  dot TEXT NOT NULL, problem TEXT NOT NULL, evidence TEXT NOT NULL,
  placeholder INTEGER NOT NULL DEFAULT 0, checked_at TEXT,
  PRIMARY KEY (dot, problem)
);
CREATE INDEX IF NOT EXISTS idx_sp_problem ON site_problems(problem, dot);
CREATE TABLE IF NOT EXISTS problem_counts (
  problem TEXT PRIMARY KEY, sites INTEGER NOT NULL,
  placeholders INTEGER NOT NULL DEFAULT 0, updated_at TEXT
);

-- Outreach state: his data, keyed by DOT, written only from the dashboard.
CREATE TABLE IF NOT EXISTS outreach (
  dot TEXT PRIMARY KEY, selected INTEGER NOT NULL DEFAULT 0, selected_at TEXT,
  contacted_at TEXT, followup1_at TEXT, followup2_at TEXT, followup3_at TEXT,
  outcome TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_outreach_outcome ON outreach(outcome);
