#!/usr/bin/env bash
# Restores a dump into a new database first, so a broken file never touches the live data.
#   infra/deploy/restore.sh --check backups/x.dump   # try the file, then throw the copy away
#   infra/deploy/restore.sh backups/x.dump           # switch the site to it; the old data stays as msnhung_old_<time>
# To fetch one from R2: docker compose -f docker-compose.prod.yml run --rm rclone copy r2:<bucket>/<file> /backups
# shellcheck disable=SC2016 # $U and $D are expanded inside the container
set -euo pipefail
check=
[ "${1:-}" != --check ] || { check=1; shift; }
[ -f "${1:-}" ] || { echo "Usage: restore.sh [--check] <file.dump>" >&2; exit 1; }
file=$(realpath "$1")
cd "$(dirname "$0")/../.."
compose() { docker compose -f docker-compose.prod.yml "$@"; }
# Runs a command in the postgres container; $U is the user and $D the live database there.
pg() { compose exec -T postgres sh -c "U=\$POSTGRES_USER D=\$POSTGRES_DB; $1"; }

pg 'dropdb -U $U --if-exists restore_tmp && createdb -U $U restore_tmp' </dev/null
pg 'pg_restore -U $U -d restore_tmp --exit-on-error --no-owner' <"$file"
echo "Users and exams in this file:"
pg 'psql -U $U -d restore_tmp -At -c "SELECT count(*) FROM users" -c "SELECT count(*) FROM exams"' </dev/null

if [ -n "$check" ]; then
  pg 'dropdb -U $U restore_tmp' </dev/null
  echo "OK: this file can be restored."
  exit 0
fi

read -r -p "Replace the live database with this one? Type yes: " answer
[ "$answer" = yes ] || { echo "Cancelled."; exit 1; }
old=msnhung_old_$(date -u +%Y%m%d%H%M%S)
compose --profile import stop web api ocr-worker
pg "psql -v ON_ERROR_STOP=1 -1 -U \$U -d postgres -c \"ALTER DATABASE \$D RENAME TO $old\" -c \"ALTER DATABASE restore_tmp RENAME TO \$D\"" </dev/null
echo "Old data kept in database $old. Starting the site again."
infra/deploy/deploy.sh
