#!/usr/bin/env bash
# Test the migration on a throwaway local Postgres database:  PGHOST=... PGPORT=... supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
db=autonomo_sync_test_$$
createdb "$db"
trap 'dropdb "$db"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db" -f shim.sql -f ../migrations/*.sql -f sync_test.sql
