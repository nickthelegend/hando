#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
export BB_DIANA_CONFIG="${BB_DIANA_CONFIG:-$PWD/.diana/config.json}"
if (( $# > 1 )) || [[ -n "${1:-}" && "$1" != "--hando" ]]; then
  echo "Usage: scripts/run-diana.sh [--hando]" >&2
  exit 2
fi
export BB_RELAYER="${BB_RELAYER:-https://fhish-api.201-18-198-162.sslip.io}"
node scripts/chain-run.mjs diana "$@"
node scripts/diana-proof.mjs --record "$@"
