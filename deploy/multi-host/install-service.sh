#!/usr/bin/env bash
set -euo pipefail

DECRB_HOME="${DECRB_HOME:-/opt/decrb}"
sudo useradd --system --home "$DECRB_HOME" --shell /usr/sbin/nologin decrb 2>/dev/null || true
sudo install -d -o decrb -g decrb /etc/decrb /var/lib/decrb
sudo install -m 0644 "$DECRB_HOME/deploy/multi-host/decrb@.service" /etc/systemd/system/decrb@.service
sudo chmod +x "$DECRB_HOME/deploy/multi-host/run-role.sh"
sudo systemctl daemon-reload

echo "Install /etc/decrb/<role>.env, then run:"
echo "  sudo systemctl enable --now decrb@<role>"
