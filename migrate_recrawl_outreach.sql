-- The audit columns the fetch already computes and used to throw away, so a re-crawl can fill
-- them and the panel can claim them: mobile viewport, canonical tag, schema.org blocks,
-- WordPress, the bytes we read, and how long the fetch took.
ALTER TABLE sites ADD COLUMN viewport INTEGER;
ALTER TABLE sites ADD COLUMN canonical INTEGER;
ALTER TABLE sites ADD COLUMN jsonld INTEGER;
ALTER TABLE sites ADD COLUMN wordpress INTEGER;
ALTER TABLE sites ADD COLUMN bytes INTEGER;
ALTER TABLE sites ADD COLUMN ms INTEGER;

-- His own record of where each carrier stands. Keyed by DOT, written only by the dashboard,
-- never by the feed or a re-crawl: a feed run can add carriers but cannot touch a row here.
CREATE TABLE IF NOT EXISTS outreach (
  dot TEXT PRIMARY KEY,
  selected INTEGER NOT NULL DEFAULT 0,
  selected_at TEXT,
  contacted_at TEXT,
  followup1_at TEXT,
  followup2_at TEXT,
  followup3_at TEXT,
  outcome TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_outreach_outcome ON outreach(outcome);
