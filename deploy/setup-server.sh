#!/usr/bin/env bash
# One-time server setup, run on the server as the ubuntu user:  bash setup-server.sh
#  1. opens ports 80 and 443 in the server's own firewall
#  2. replaces the nginx site (HTTPS, correct /api and /uploads proxying); the old one is backed up
#  3. makes an SSH key that only GitHub Actions uses
# Safe to run again.
set -Eeuo pipefail

DOMAIN=yathratravel.duckdns.org
IP=129.203.72.148
APP=/home/ubuntu/Yathra-AI-Powered-Travel-Planner
CERT=/etc/letsencrypt/live/$DOMAIN
WORK="$HOME/yathra-deploy"
KEY="$WORK/github_actions_key"

[ -d "$APP/backend" ] || { echo "Not found: $APP"; exit 1; }
sudo -n true || { echo "This user needs sudo without a password"; exit 1; }
sudo test -e "$CERT/fullchain.pem" || {
  echo "No certificate for $DOMAIN. First run: sudo certbot --nginx -d $DOMAIN"; exit 1; }
mkdir -p "$WORK"
chmod 700 "$WORK"

echo "== 1. Firewall"
for port in 80 443; do
  sudo iptables -S INPUT | grep -qE -- "--dport $port .*ACCEPT" ||
    sudo iptables -I INPUT 1 -p tcp --dport $port -j ACCEPT
done
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save; fi

echo "== 2. nginx"
BACKUP="$WORK/nginx-$(date +%Y%m%d-%H%M%S)"
sudo cp -a /etc/nginx "$BACKUP"
restore() {
  echo "nginx setup failed, putting the old config back from $BACKUP"
  sudo rm -rf /etc/nginx/sites-enabled /etc/nginx/sites-available /etc/nginx/conf.d
  sudo cp -a "$BACKUP/sites-enabled" "$BACKUP/sites-available" "$BACKUP/conf.d" /etc/nginx/
  sudo nginx -t && sudo systemctl reload nginx
  exit 1
}
trap restore ERR
# Switch off the old YATHRA site, whatever its file is called. Other sites stay.
for f in /etc/nginx/sites-enabled/*; do
  if sudo grep -qE "$DOMAIN|${IP//./\\.}|$APP" "$f"; then sudo rm "$f"; fi
done
sudo tee /etc/nginx/sites-available/yathra >/dev/null <<NGINX
server {
    listen 80;
    server_name $DOMAIN $IP;
    return 301 https://$DOMAIN\$request_uri;
}

server {
    listen 443 ssl http2;
    server_name $DOMAIN;

    ssl_certificate $CERT/fullchain.pem;
    ssl_certificate_key $CERT/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    root $APP/frontend/dist;
    index index.html;
    client_max_body_size 10m;  # partner photos are up to 8 MB
    include snippets/yathra-security.conf;

    # No slash after the port: the backend's own paths start with /api
    location ~ ^/(api|uploads)/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 180s;  # AI plans can take a while
    }

    # Pages built before the pipeline existed call /api/api/... and /api/uploads/...
    location ^~ /api/api/ {
        proxy_pass http://127.0.0.1:8000/api/;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 180s;
    }
    location ^~ /api/uploads/ {
        proxy_pass http://127.0.0.1:8000/uploads/;
    }

    # File names change with every build, so browsers may keep them
    location /assets/ {
        try_files \$uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable";
        include snippets/yathra-security.conf;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
        add_header Cache-Control "no-cache";
        include snippets/yathra-security.conf;
    }
}
NGINX
# A location with its own add_header drops the ones above it, so every such block includes this file
sudo mkdir -p /etc/nginx/snippets
sudo tee /etc/nginx/snippets/yathra-security.conf >/dev/null <<'HEADERS'
add_header X-Frame-Options "DENY" always;
add_header Content-Security-Policy "frame-ancestors 'none'" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), geolocation=(self), microphone=(self)" always;
add_header Strict-Transport-Security "max-age=15552000" always;
HEADERS
# nginx.conf switches gzip on, but only for HTML
sudo tee /etc/nginx/conf.d/yathra-gzip.conf >/dev/null <<'GZIP'
gzip_types text/css application/javascript text/javascript application/json image/svg+xml;
gzip_min_length 1024;
gzip_comp_level 5;
gzip_vary on;
gzip_proxied any;
GZIP
sudo ln -sfn /etc/nginx/sites-available/yathra /etc/nginx/sites-enabled/yathra
sudo nginx -t
sudo systemctl reload nginx
trap - ERR

echo "== 3. Key for GitHub Actions"
mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"
if ! grep -q 'github-actions-yathra$' "$HOME/.ssh/authorized_keys" 2>/dev/null; then
  rm -f "$KEY" "$KEY.pub"
  ssh-keygen -q -t ed25519 -N '' -C github-actions-yathra -f "$KEY"
  # start on a new line even if the file does not end with one
  printf '\nrestrict %s\n' "$(cat "$KEY.pub")" >> "$HOME/.ssh/authorized_keys"
  chmod 600 "$HOME/.ssh/authorized_keys"
fi

echo
curl -fsS -m 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health" && echo "  <- HTTPS works on the server"
echo "Done. The private key for GitHub is in $KEY"
