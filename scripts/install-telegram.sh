#!/bin/sh
set -eu
cat > /etc/systemd/system/amor-telegram.service <<'EOF'
[Unit]
Description=Amor Telegram bot polling
After=network-online.target postgresql.service
Requires=postgresql.service
[Service]
User=amor
Group=amor
WorkingDirectory=/opt/amor
EnvironmentFile=/etc/amor/amor.env
ExecStart=/usr/bin/node node_modules/tsx/dist/cli.mjs src/telegram/poller.ts
Restart=on-failure
RestartSec=5
TimeoutStopSec=40
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now amor-telegram
