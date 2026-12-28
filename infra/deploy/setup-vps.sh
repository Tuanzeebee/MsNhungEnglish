#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 VPS. Run as root, from a copy of this folder (docs/deploy.md):
#   bash setup-vps.sh "ssh-ed25519 AAAA... github-deploy"
# The argument is the PUBLIC half of the key GitHub Actions deploys with. Safe to run again.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root." >&2; exit 1; }
key=${1:-}
[[ $key == ssh-* ]] || { echo 'Usage: setup-vps.sh "<public SSH key for deploys>"' >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
app=/opt/msnhung

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades cron curl openssl
systemctl enable --now docker cron

# Note: membership of the docker group is as powerful as root. Guard the deploy key accordingly.
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
auth=/home/deploy/.ssh/authorized_keys
touch "$auth"
grep -qxF "$key" "$auth" || echo "$key" >>"$auth"
chown deploy:deploy "$auth"
chmod 600 "$auth"

# Turning passwords off without a key for root would lock the owner out.
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' \
    >/etc/ssh/sshd_config.d/00-msnhung.conf
  sshd -t
  systemctl reload ssh
else
  echo "!! Password login is still ON: add your own key to /root/.ssh/authorized_keys, then run this again."
fi

for port in $(sshd -T | awk '$1 == "port" { print $2 }') 80 443; do ufw allow "$port/tcp" >/dev/null; done
echo y | ufw enable

if [ -z "$(swapon --show)" ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

install -d -o deploy -g deploy "$app"
install -d -m 700 -o deploy -g deploy "$app/certs" "$app/backups"
if [ ! -f "$app/.env" ]; then
  sed -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 32)/" \
    -e "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" "$here/env.example" |
    install -m 600 -o deploy -g deploy /dev/stdin "$app/.env"
fi

# 19:00 UTC = 02:00 in Vietnam (a fresh VPS runs on UTC)
echo "0 19 * * * deploy [ ! -x $app/infra/deploy/backup.sh ] || $app/infra/deploy/backup.sh >>$app/backups/backup.log 2>&1" \
  >/etc/cron.d/msnhung-backup

echo
echo "Done. Next:"
echo "  1. Fill in $app/.env"
echo "  2. Save the Cloudflare Origin Certificate as $app/certs/origin.pem and its key as $app/certs/origin.key"
echo "  3. Set this GitHub Actions variable (Settings > Secrets and variables > Actions > Variables):"
echo "     VPS_KNOWN_HOSTS = vps $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
