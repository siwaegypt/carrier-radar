-- Cloudflare D1 schema. Free plan: 5 GB storage, 100k rows written/day, 5M rows read/day.
CREATE TABLE IF NOT EXISTS carriers (
  dot            TEXT PRIMARY KEY,
  legal_name     TEXT NOT NULL,
  dba_name       TEXT,
  city           TEXT, state TEXT, zip TEXT,
  phone TEXT, cell TEXT, email TEXT,
  email_kind     TEXT,            -- 'free' | 'own'
  email_domain   TEXT,
  add_date       TEXT,            -- YYYYMMDD from FMCSA ADD_DATE
  power_units    TEXT, drivers TEXT,
  status_code    TEXT,
  first_seen     TEXT,            -- when our pipeline first saw this DOT
  updated_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_carriers_state ON carriers(state);
CREATE INDEX IF NOT EXISTS idx_carriers_add   ON carriers(add_date);
CREATE INDEX IF NOT EXISTS idx_carriers_name  ON carriers(legal_name);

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
  checked_at TEXT
);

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
