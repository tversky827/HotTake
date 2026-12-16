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
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"
FILTER="${1:-}"

WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
cleanup() { pg_ctl -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  # initdb refuses to run as root; use the postgres OS user if available.
  chown -R postgres "$WORK" 2>/dev/null || true
  RUN_AS=(su postgres -s /bin/bash -c)
fi
run() { if [ ${#RUN_AS[@]} -gt 0 ]; then "${RUN_AS[@]}" "PATH=$PATH $*"; else bash -c "$*"; fi; }

run "initdb -D '$WORK/data' -U postgres -A trust >/dev/null"
run "pg_ctl -D '$WORK/data' -o \"-p $PORT -k '$WORK' -c listen_addresses=''\" -l '$WORK/log' -w start >/dev/null"

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres)
"${PSQL[@]}" -d postgres -c "create database hottake_test" >/dev/null
DB=("${PSQL[@]}" -d hottake_test)

echo "→ applying shim"
"${DB[@]}" -f "$ROOT/tests/shim/supabase_shim.sql" >/dev/null
for f in "$ROOT"/migrations/*.sql; do
  echo "→ migration $(basename "$f")"
  "${DB[@]}" -f "$f" >/dev/null
done
"${DB[@]}" -f "$ROOT/tests/shim/test_helpers.sql" >/dev/null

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
