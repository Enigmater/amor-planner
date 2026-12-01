#!/bin/sh
set -eu
cd /opt/amor
id amor >/dev/null 2>&1 || useradd --system --home-dir /opt/amor --shell /usr/sbin/nologin amor
if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='amor'" | grep -q 1; then
  runuser -u postgres -- psql -c 'CREATE ROLE amor LOGIN'
fi
if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='amor'" | grep -q 1; then
  runuser -u postgres -- createdb --owner amor amor
fi
install -d -m 750 /etc/amor
cat > /etc/amor/amor.env <<'EOF'
NODE_ENV=production
DATABASE_URL=postgresql://amor@localhost/amor?host=/var/run/postgresql
APP_ORIGIN=https://planner.amoraura.ru
NEXT_TELEMETRY_DISABLED=1
EOF
chmod 600 /etc/amor/amor.env
cat > /etc/systemd/system/amor.service <<'EOF'
[Unit]
Description=Amor planner
After=network.target postgresql.service
Requires=postgresql.service
[Service]
User=amor
Group=amor
WorkingDirectory=/opt/amor
EnvironmentFile=/etc/amor/amor.env
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3081
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/amor/.next
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/nginx/sites-available/amor <<'EOF'
server {
  listen 3080;
  server_name _;
  client_max_body_size 64k;
  location / {
    proxy_pass http://127.0.0.1:3081;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
EOF
ln -sfn /etc/nginx/sites-available/amor /etc/nginx/sites-enabled/amor
nginx -t
chown -R amor:amor /opt/amor/.next
systemctl daemon-reload
systemctl enable --now amor
systemctl reload nginx
