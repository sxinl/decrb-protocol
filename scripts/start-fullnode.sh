#!/usr/bin/env bash
set -euo pipefail

DATADIR="${DATADIR:-./runtime-data/geth-fullnode}"
GENESIS="${GENESIS:-./config/genesis.json}"
NETWORK_ID="${NETWORK_ID:-1337}"
BOOTNODES="${BOOTNODES:?set BOOTNODES}"

if [ ! -d "$DATADIR/geth/chaindata" ]; then
  geth init --datadir "$DATADIR" "$GENESIS"
fi

exec geth \
  --datadir "$DATADIR" \
  --networkid "$NETWORK_ID" \
  --http --http.addr 0.0.0.0 --http.port "${HTTP_PORT:-8545}" \
  --http.api eth,net,web3,txpool,clique,admin \
  --ws --ws.addr 0.0.0.0 --ws.port "${WS_PORT:-8546}" \
  --bootnodes "$BOOTNODES" \
  --syncmode full --gcmode archive \
  --port "${P2P_PORT:-30303}"
