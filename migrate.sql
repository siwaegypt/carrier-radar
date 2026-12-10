-- Migration for a database created before the feed existed (carrier_radar, Dec 2026).
-- Safe to run more than once.
ALTER TABLE carriers ADD COLUMN enriched_at TEXT;
ALTER TABLE sites ADD COLUMN socials TEXT;
CREATE INDEX IF NOT EXISTS idx_carriers_mail ON carriers(email_kind);
CREATE INDEX IF NOT EXISTS idx_sites_index ON sites(indexability);
CREATE TABLE IF NOT EXISTS summary (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  carriers INTEGER, with_site INTEGER, free_email INTEGER, available_domains INTEGER,
  with_dupes INTEGER, blocked INTEGER, with_socials INTEGER,
  states TEXT, updated_at TEXT
);
