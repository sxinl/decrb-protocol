#!/usr/bin/env bash
set -euo pipefail

GENESIS="${GENESIS:-./config/genesis.json}"
BASE="${BASE:-./runtime-data}"

for node in sealer1 sealer2 sealer3 fullnode1 fullnode2; do
  mkdir -p "$BASE/$node"
  geth init --datadir "$BASE/$node" "$GENESIS"
done
