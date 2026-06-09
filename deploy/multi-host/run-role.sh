#!/usr/bin/env bash
set -euo pipefail

ROLE="${1:-${DECRB_ROLE:-}}"
if [[ -z "$ROLE" ]]; then
  echo "usage: run-role.sh <provider|rve|rve-coordinator|tee|auditor|controller>" >&2
  exit 2
fi

cd "${DECRB_HOME:-/opt/decrb}"
PROFILE="${SECURITY_PROFILE:-lite}"

case "$ROLE" in
  provider)
    exec npm run start:provider
    ;;
  rve)
    if [[ "${SECURE_EXPERIMENT:-0}" == "1" ]]; then
      exec gramine-sgx "${GRAMINE_RVE_APP:-decrb-rve}"
    fi
    exec npm run start:rve
    ;;
  rve-coordinator)
    exec npm run start:rve-coordinator
    ;;
  tee)
    if [[ "${SECURE_EXPERIMENT:-0}" == "1" ]]; then
      exec gramine-sgx "${GRAMINE_TEE_APP:-decrb-tee}"
    fi
    exec npm run start:tee
    ;;
  auditor)
    exec npm run start:auditor
    ;;
  controller)
    exec npm run controller -- watch
    ;;
  *)
    echo "unknown DECRB role: $ROLE" >&2
    exit 2
    ;;
esac
