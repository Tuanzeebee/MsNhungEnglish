#!/usr/bin/env bash
# Prepares an Ubuntu 22.04/24.04 VPS. Run as root, from a copy of this folder (docs/vps-ssh.md):
#   bash setup-vps.sh "ssh-ed25519 AAAA... github-deploy" [domain]
# The key is the PUBLIC half of the one GitHub Actions deploys with. Safe to run again, and on a VPS that ran
# another project: it keeps an existing Docker, and stops or warns instead of cutting that project off.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root." >&2; exit 1; }
key=${1:-}
domain=${2:-msnhungenglish.com}
[[ $key == ssh-* && $domain =~ ^[a-z0-9.-]+$ ]] || { echo 'Usage: setup-vps.sh "<public SSH key for deploys>" [domain]' >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
app=/opt/msnhung

# Checks first: nothing is changed when one of these stops the script.
packages=(unattended-upgrades cron curl openssl)
# Oracle's Ubuntu keeps its firewall in iptables-persistent. Installing ufw would remove that, so leave it alone.
own_firewall=
if dpkg -s iptables-persistent >/dev/null 2>&1; then own_firewall=1; else packages+=(ufw); fi
if ! command -v docker >/dev/null; then
  packages+=(docker.io docker-compose-v2)
elif [[ $(docker compose up --help 2>&1) != *--wait-timeout* ]]; then
  # Installing Ubuntu's Docker over another one can remove it, with the containers that run on it.
  echo "Docker is here but its compose plugin is missing or too old: update it, then run this again." >&2
  exit 1
fi
web_ports=$(ss -Hltnp '( sport = :80 or sport = :443 )')
if [ -n "$web_ports" ] && [ -z "$(docker ps -q --filter name=msnhung-prod-caddy 2>/dev/null)" ]; then
  printf 'Ports 80/443 are in use. Stop the old web server first (docs/vps-ssh.md):\n%s\n' "$web_ports" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq "${packages[@]}"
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

if [ -n "$own_firewall" ]; then
  echo "Firewall: keeping the iptables rules this VPS already has (Docker opens 80 and 443 itself)."
else
  allowed=" 80/tcp 443/tcp 68/udp 546/udp " # the last two: the VPS asking for its own address
  for port in $(sshd -T | awk '$1 == "port" { print $2 }'); do allowed+="$port/tcp "; done
  for port in $allowed; do [[ $port == */udp ]] || ufw allow "$port" >/dev/null; done
  # Ports of other programs that turning the firewall on would close (Docker's own ports are not affected by ufw).
  others=
  for port in $(ss -Htulnp | awk '!/docker-proxy/ && $5 !~ /^(127\.|\[::1\])/ { n = split($5, a, ":"); print a[n] "/" $1 }' | sort -u); do
    [[ $allowed == *" $port "* ]] || others+="$port "
  done
  if [[ $(ufw status) != *"Status: active"* ]]; then
    if [ -z "$others" ]; then
      echo y | ufw enable
    else
      echo "!! Firewall left OFF: it would close $others"
      echo "   Still needed: ufw allow <port>/tcp. Not needed: stop that program. Then: ufw enable"
    fi
  fi
fi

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
    -e "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" \
    -e "s/msnhungenglish\.com/$domain/" "$here/env.example" |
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
