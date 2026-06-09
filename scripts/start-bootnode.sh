#!/usr/bin/env bash
set -euo pipefail

NODEKEY_HEX="${NODEKEY_HEX:?set NODEKEY_HEX}"
EXT_IP="${EXT_IP:-127.0.0.1}"
PORT="${PORT:-30301}"

bootnode -nodekeyhex "$NODEKEY_HEX" -addr "$EXT_IP:$PORT"
