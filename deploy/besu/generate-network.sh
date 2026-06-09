#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BESU_DIR="${ROOT}/deploy/besu"
OUTPUT="${BESU_DIR}/networkFiles"
IMAGE="${BESU_IMAGE:-hyperledger/besu:26.5.0}"

case "$(realpath -m "${OUTPUT}")" in
  "${BESU_DIR}"/*) rm -rf -- "${OUTPUT}" ;;
  *) echo "refusing to remove path outside deploy/besu" >&2; exit 1 ;;
esac

docker run --rm -v "${BESU_DIR}:/work" "${IMAGE}" operator generate-blockchain-config \
  --config-file=/work/qbftConfigFile.json \
  --to=/work/networkFiles \
  --private-key-file-name=key

mapfile -t KEY_DIRS < <(find "${OUTPUT}/keys" -mindepth 1 -maxdepth 1 -type d | sort)
test "${#KEY_DIRS[@]}" -eq 4
mkdir -p "${OUTPUT}/nodes"
for index in 0 1 2 3; do
  target="${OUTPUT}/nodes/validator-$((index + 1))"
  mkdir -p "${target}"
  install -m 0600 "${KEY_DIRS[$index]}/key" "${target}/key"
  install -m 0644 "${KEY_DIRS[$index]}/key.pub" "${target}/key.pub"
done

BOOTNODE_PUBLIC_KEY="$(tr -d '\r\n' < "${OUTPUT}/nodes/validator-1/key.pub")"
BOOTNODE_PUBLIC_KEY="${BOOTNODE_PUBLIC_KEY#0x}"
printf 'BESU_IMAGE=%s\nBESU_BOOTNODE_PUBLIC_KEY=%s\n' \
  "${IMAGE}" "${BOOTNODE_PUBLIC_KEY}" > "${BESU_DIR}/.env"
echo "Generated QBFT network under ${OUTPUT}"
