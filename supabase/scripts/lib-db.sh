#!/usr/bin/env bash
# Shared by db-test.sh and db-perf.sh: starts a throwaway PostgreSQL and
# applies the Supabase shim + every migration. Sets DB=(psql ... -d hottake_test).
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"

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

