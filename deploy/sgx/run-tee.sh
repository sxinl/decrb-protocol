#!/usr/bin/env bash
set -euo pipefail

test "${SECURE_EXPERIMENT:-0}" = "1"
test "${CRYPTO_BACKEND:-}" = "mcl"
test -r "${PRIVATE_KEY_FILE:?PRIVATE_KEY_FILE is required}"
test -r "${BLS_SECRET_KEY_FILE:?BLS_SECRET_KEY_FILE is required}"
test -x "${DECRB_BLS_CLI:?DECRB_BLS_CLI is required}"

exec /usr/bin/node /opt/decrb/node_modules/tsx/dist/cli.mjs /opt/decrb/nodes/tee-e/src/main.ts
