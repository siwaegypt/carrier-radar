"""Re-run the duplicate-name check for carriers enriched on one date.

The 577 carriers enriched on 2026-12-14 were processed while the census API was throttling, and
the old dupes() treated a failed lookup as "no duplicates", so their duplicate rows were never
written. This recomputes them and writes what it finds. Nothing else is touched.
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from feed import d1, q, chunks, dupe_lookup  # noqa: E402

DATE = '2026-12-14'
for i, a in enumerate(sys.argv):
    if a == '--date' and i + 1 < len(sys.argv):
        DATE = sys.argv[i + 1]

rows = d1("SELECT dot, legal_name FROM carriers WHERE enriched_at LIKE '" + DATE + "%'")
print(f'carriers enriched on {DATE}: {len(rows)}')

found, failed, written = 0, [], 0
for r in rows:
    out = dupe_lookup(str(r['dot']), r.get('legal_name') or '')
    if out is None:
        failed.append(str(r['dot']))
        continue
    if out:
        found += 1
    parts = ['(' + ','.join([q(str(r['dot'])), q(n['dot']), q(n['name']), q(n['city']),
                             q(n['state']), q(n['ratio'])]) + ')' for n in out]
    for part in chunks(parts, 60):
        d1('INSERT OR REPLACE INTO name_dupes (dot, other_dot, other_name, other_city, '
           'other_state, ratio) VALUES ' + ','.join(part))
        written += len(part)

print(json.dumps({'carriers': len(rows), 'with_dupes': found, 'dupe_rows_written': written,
                  'failed': len(failed), 'failed_dots': failed[:20]}))
