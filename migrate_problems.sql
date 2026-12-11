-- One row per (carrier site, problem). Derived from columns the audit already stores, so a
-- problem can always be checked against the evidence that put the site in it.
-- placeholder = 1 when the site itself is a coming-soon/parked page, so a category can say how
-- much of it is placeholder sites rather than live ones.
CREATE TABLE IF NOT EXISTS site_problems (
  dot TEXT NOT NULL,
  problem TEXT NOT NULL,
  evidence TEXT NOT NULL,
  placeholder INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT,
  PRIMARY KEY (dot, problem)
);
CREATE INDEX IF NOT EXISTS idx_sp_problem ON site_problems(problem, dot);

-- The counters the problems panel reads instead of counting site_problems on every view.
CREATE TABLE IF NOT EXISTS problem_counts (
  problem TEXT PRIMARY KEY,
  sites INTEGER NOT NULL,
  placeholders INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
