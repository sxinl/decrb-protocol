#!/usr/bin/env bash
set -euo pipefail

DATADIR="${DATADIR:-./runtime-data/geth-sealer}"
GENESIS="${GENESIS:-./config/genesis.json}"
NETWORK_ID="${NETWORK_ID:-1337}"
ACCOUNT="${ACCOUNT:?set ACCOUNT}"
PASSWORD_FILE="${PASSWORD_FILE:-./config/password.txt}"
NODEKEY="${NODEKEY:-./config/nodekeys/sealer1/key}"
BOOTNODES="${BOOTNODES:-}"

if [ ! -d "$DATADIR/geth/chaindata" ]; then
  geth init --datadir "$DATADIR" "$GENESIS"
fi

exec geth \
  --datadir "$DATADIR" \
  --networkid "$NETWORK_ID" \
  --http --http.addr 0.0.0.0 --http.port "${HTTP_PORT:-8545}" \
  --http.api eth,net,web3,txpool,clique,admin \
  --ws --ws.addr 0.0.0.0 --ws.port "${WS_PORT:-8546}" \
  --allow-insecure-unlock \
  --unlock "$ACCOUNT" --password "$PASSWORD_FILE" \
  --mine --miner.etherbase "$ACCOUNT" \
  --syncmode full --gcmode archive \
  --nodekey "$NODEKEY" \
  ${BOOTNODES:+--bootnodes "$BOOTNODES"} \
  --port "${P2P_PORT:-30303}"
