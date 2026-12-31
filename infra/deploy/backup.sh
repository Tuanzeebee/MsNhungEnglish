#!/usr/bin/env bash
# Dumps the database to backups/ (kept 3 days) and to the private R2 bucket BACKUP_BUCKET (kept 14 days).
#   infra/deploy/backup.sh            # nightly, from /etc/cron.d/msnhung-backup
#   infra/deploy/backup.sh --local    # before each deploy: no upload
set -euo pipefail
cd "$(dirname "$0")/../.."
compose() { docker compose -f docker-compose.prod.yml "$@"; }

mkdir -p backups
file=msnhung-$(date -u +%Y%m%dT%H%M%SZ).dump
trap 'rm -f "backups/$file.part"' EXIT
# To a temporary name first, so a dump that stops halfway is never kept or uploaded.
# shellcheck disable=SC2016 # expanded inside the container
compose exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' >"backups/$file.part"
mv "backups/$file.part" "backups/$file"
find backups -name 'msnhung-*.dump' -mtime +3 -delete
echo "backup: backups/$file ($(du -h "backups/$file" | cut -f1))"
[ "${1:-}" != --local ] || exit 0

bucket=$(sed -n 's/^BACKUP_BUCKET=//p' .env | tail -n 1 | tr -d "\"'\r")
[ -n "$bucket" ] || { echo "backup: BACKUP_BUCKET is empty, nothing uploaded" >&2; exit 0; }
compose run --rm -T rclone copyto "/backups/$file" "r2:$bucket/$file"
compose run --rm -T rclone delete --min-age 14d --include 'msnhung-*.dump' "r2:$bucket"
echo "backup: uploaded to $bucket"
