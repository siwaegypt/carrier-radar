"""Rebuild the shared site-problem tables from what the audit already stored.

No site is fetched. Run this after a schema change, after a re-crawl that changed existing
site rows, or to repair the tables; the daily feed keeps them current on its own.

    CF_TOKEN=... CF_ACCOUNT=... CF_D1=... python tools/rebuild_problems.py
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import feed  # noqa: E402  (sets up the D1 client from the environment)

if __name__ == '__main__':
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    feed.ensure_deferred_table()
    print(feed.rebuild_problems(None, now))
    print(feed.refresh_problem_counts(now))
