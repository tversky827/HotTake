#!/usr/bin/env bash
# Loads a large synthetic dataset into a throwaway database and times the hot
# read paths. Also checks that seed.sql applies cleanly.
#   ./supabase/scripts/db-perf.sh                # 20k users, 200k posts, 2M ratings
#   USERS=2000 POSTS=20000 RATINGS=200000 COMMENTS=30000 ./supabase/scripts/db-perf.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/scripts/lib-db.sh"

echo "→ seed.sql"
"${DB[@]}" -f "$ROOT/seed.sql" >/dev/null && echo "  seed applied OK"

echo "→ generating data (this takes a few minutes)"
time "${DB[@]}" -v users="${USERS:-20000}" -v posts="${POSTS:-200000}" -v ratings="${RATINGS:-2000000}" -v comments="${COMMENTS:-300000}" \
  -f "$ROOT/perf/generate.sql"
echo "→ benchmarks (median of 5 runs, ms)"
"${DB[@]}" -P pager=off -f "$ROOT/perf/bench.sql"
if [ -n "${EXTRA_SQL:-}" ]; then "${DB[@]}" -P pager=off -f "$EXTRA_SQL"; fi
