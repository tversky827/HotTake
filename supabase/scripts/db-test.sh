#!/usr/bin/env bash
# Spins up a throwaway local PostgreSQL, applies the Supabase shim + every
# migration, then runs the SQL security/behaviour tests in supabase/tests.
#
#   ./supabase/scripts/db-test.sh            # run all tests
#   ./supabase/scripts/db-test.sh 02_rating  # run tests whose filename matches
#
# Requires PostgreSQL 15+ server binaries (initdb/pg_ctl) on PATH or in
# /usr/lib/postgresql/*/bin. No Docker needed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FILTER="${1:-}"
source "$ROOT/scripts/lib-db.sh"

PASS=0; FAIL=0
for t in "$ROOT"/tests/*.sql; do
  name="$(basename "$t")"
  if [ -n "$FILTER" ] && [[ "$name" != *"$FILTER"* ]]; then continue; fi
  # each test file runs inside a transaction that is rolled back
  if out=$( { echo "begin;"; cat "$t"; echo "rollback;"; } | "${DB[@]}" -o /dev/null 2>&1 ); then
    n=$(grep -c "ok - " <<<"$out" || true)
    echo "✔ $name ($n assertions)"
    PASS=$((PASS+1))
  else
    echo "✘ $name"
    echo "$out" | grep -v "^NOTICE:  ok - " | sed 's/^/    /'
    FAIL=$((FAIL+1))
  fi
done
echo
echo "test files passed: $PASS, failed: $FAIL"
[ "$FAIL" -eq 0 ]
