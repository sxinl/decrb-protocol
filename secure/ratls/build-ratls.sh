#!/usr/bin/env bash
set -euo pipefail

: "${GRAMINE_RATLS_ROOT:?set GRAMINE_RATLS_ROOT to the Gramine RA-TLS install/build prefix}"
: "${SGX_SIGNER_KEY:?set SGX_SIGNER_KEY to a production enclave signing key}"
: "${RATLS_MODE:?set RATLS_MODE to server or client}"
: "${RATLS_LISTEN_ENDPOINT:?set RATLS_LISTEN_ENDPOINT to host:port}"
: "${RATLS_REMOTE_ENDPOINT:?set RATLS_REMOTE_ENDPOINT to host:port}"
: "${PEER_MRENCLAVE:?set PEER_MRENCLAVE to the accepted peer measurement}"
: "${PEER_MRSIGNER:?set PEER_MRSIGNER to the accepted peer signer measurement}"
: "${PEER_ISV_PROD_ID:?set PEER_ISV_PROD_ID}"
: "${PEER_ISV_SVN:?set PEER_ISV_SVN}"

case "${RATLS_MODE}" in
  server) remote_flag="--upstream" ;;
  client) remote_flag="--peer" ;;
  *) echo "RATLS_MODE must be server or client" >&2; exit 2 ;;
esac

cmake -S secure/ratls -B secure/ratls/build \
  -DCMAKE_BUILD_TYPE=Release \
  -DGRAMINE_RATLS_ROOT="${GRAMINE_RATLS_ROOT}"
cmake --build secure/ratls/build --parallel

mkdir -p secure/ratls/runtime/bin
install -m 0755 secure/ratls/build/decrb-ratls-proxy secure/ratls/runtime/bin/
gramine-manifest \
  -Ddecrb_bin_dir="$(pwd)/secure/ratls/runtime/bin" \
  -Dmode="${RATLS_MODE}" \
  -Dlisten_endpoint="${RATLS_LISTEN_ENDPOINT}" \
  -Dremote_flag="${remote_flag}" \
  -Dremote_endpoint="${RATLS_REMOTE_ENDPOINT}" \
  -Dpeer_mrenclave="${PEER_MRENCLAVE}" \
  -Dpeer_mrsigner="${PEER_MRSIGNER}" \
  -Dpeer_isv_prod_id="${PEER_ISV_PROD_ID}" \
  -Dpeer_isv_svn="${PEER_ISV_SVN}" \
  secure/ratls/decrb-ratls.manifest.template \
  secure/ratls/runtime/decrb-ratls.manifest
gramine-sgx-sign \
  --manifest secure/ratls/runtime/decrb-ratls.manifest \
  --output secure/ratls/runtime/decrb-ratls.manifest.sgx \
  --key "${SGX_SIGNER_KEY}"
