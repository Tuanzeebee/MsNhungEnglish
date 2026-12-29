#!/usr/bin/env bash
# Runs on the VPS: put one version live, or go back to the previous one if it does not come up.
#   infra/deploy/deploy.sh <image tag = commit SHA>
#   infra/deploy/deploy.sh            # same version again, after editing .env
set -euo pipefail
cd "$(dirname "$0")/../.."
exec 9>.deploy.lock
flock -n 9 || { echo "Another deploy is running." >&2; exit 1; }

compose() { docker compose -f docker-compose.prod.yml "$@"; }
# Last value of a key in .env, without quotes.
setting() { sed -n "s/^$1=//p" .env | tail -n 1 | tr -d "\"'\r"; }

prev=$(setting IMAGE_TAG)
export IMAGE_TAG=${1:-$prev}
[ -n "$IMAGE_TAG" ] || { echo "Usage: deploy.sh <image tag>" >&2; exit 1; }
[ -z "$(setting OPENAI_API_KEY)" ] || export COMPOSE_PROFILES=import

echo "==> Checking configuration ($IMAGE_TAG)"
compose config --quiet
# Only what is missing: CI logs the VPS out of GHCR, so running this by hand must work with the images already here.
for image in $(compose config --images); do
  # A named version is fetched again: CI may have rebuilt the same commit for another SITE_HOST.
  if [ -n "${1:-}" ] && [[ $image == ghcr.io/tuanzeebee/* ]] && docker pull --quiet "$image"; then continue; fi
  docker image inspect "$image" >/dev/null 2>&1 || docker pull --quiet "$image"
done
compose run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile

echo "==> Backing up and migrating the database"
compose up -d --wait postgres
infra/deploy/backup.sh --local
# If this fails the old version is still running. Never "migrate down" here: it drops tables with real orders.
compose run --rm -T api migrate up

start() {
  compose up -d --wait --wait-timeout 180 --remove-orphans &&
    compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile &&
    compose exec -T caddy wget -q -O /dev/null http://web:3000/api/healthz
}

echo "==> Starting"
if ! start; then
  compose logs --tail 50 api web caddy >&2 || true
  if [ -n "$prev" ] && [ "$prev" != "$IMAGE_TAG" ]; then
    echo "!! $IMAGE_TAG did not come up. Going back to $prev" >&2
    export IMAGE_TAG=$prev
    start || echo "!! $prev did not come up either: look at the server now" >&2
  fi
  exit 1
fi
[ -n "${COMPOSE_PROFILES:-}" ] || compose --profile import stop ocr-worker

sed -i '/^IMAGE_TAG=/d' .env
echo "IMAGE_TAG=$IMAGE_TAG" >>.env
# Keep a week of images, for going back quickly. Only ours: the VPS may hold another project's images.
echo y | docker image prune --all --filter label=app=msnhung --filter until=168h >/dev/null || true
echo "==> $IMAGE_TAG is live"
