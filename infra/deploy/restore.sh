#!/usr/bin/env bash
# Restores a dump into a new database first, so a broken file never touches the live data.
#   infra/deploy/restore.sh --check backups/x.dump   # try the file, then throw the copy away
#   infra/deploy/restore.sh backups/x.dump           # switch the site to it; the old data stays as msnhung_old_<time>
# Moving to another domain or R2 account: file addresses are stored in the database, so list what changed (docs/vps-ssh.md):
#   infra/deploy/restore.sh backups/x.dump media.old.com=media.new.com
# To fetch one from R2: docker compose -f docker-compose.prod.yml run --rm rclone copy r2:<bucket>/<file> /backups
# shellcheck disable=SC2016 # $U and $D are expanded inside the container
set -euo pipefail
check=
[ "${1:-}" != --check ] || { check=1; shift; }
[ -f "${1:-}" ] || { echo "Usage: restore.sh [--check] <file.dump> [old=new ...]" >&2; exit 1; }
file=$(realpath "$1")
shift
swap=(-e '')
for pair in "$@"; do
  [[ $pair =~ ^[A-Za-z0-9.-]+=[A-Za-z0-9.-]+$ ]] || { echo "Not old=new (letters, digits, dots, dashes): $pair" >&2; exit 1; }
  old=${pair%%=*}
  swap+=(-e "s/${old//./\\.}/${pair#*=}/g")
done
cd "$(dirname "$0")/../.."
compose() { docker compose -f docker-compose.prod.yml "$@"; }
# Runs a command in the postgres container; $U is the user and $D the live database there.
pg() { compose exec -T postgres sh -c "U=\$POSTGRES_USER D=\$POSTGRES_DB; $1"; }

pg 'dropdb -U $U --if-exists restore_tmp && createdb -U $U restore_tmp' </dev/null
# As text, so that sed reaches every column; one transaction, stopping at the first error.
pg 'pg_restore -f - --no-owner' <"$file" | LC_ALL=C sed "${swap[@]}" |
  pg 'psql -X -q -1 -v ON_ERROR_STOP=1 -o /dev/null -U $U -d restore_tmp -f -'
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
