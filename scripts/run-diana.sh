#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
export BB_DIANA_CONFIG="${BB_DIANA_CONFIG:-$PWD/.diana/config.json}"
gateway=${BB_RELAYER:-http://127.0.0.1:8820}
if ! curl -fsS --max-time 3 "$gateway/status" >/dev/null; then
  test "$gateway" = 'http://127.0.0.1:8820'
  # Fhish's Diana runtime batches RPC reads and prices the native relayer's calls.
  runtime="$PWD/../fhish-qore/.data/diana/ops/runtime.mjs"
  opts=()
  if test -f "$runtime"; then
    mkdir -p .data/diana/ops
    opts=(--import "$runtime")
  fi
  FHISH_HOST=127.0.0.1 RAYON_NUM_THREADS=2 node "${opts[@]}" scripts/diana-relay.mjs >.diana/relay.log 2>&1 &
  relay_pid=$!
  trap 'kill "$relay_pid" 2>/dev/null || true; wait "$relay_pid" 2>/dev/null || true' EXIT
  for i in {1..60}; do
    if curl -fsS --max-time 2 "$gateway/status" >/dev/null 2>&1; then break; fi
    kill -0 "$relay_pid"
    sleep 1
  done
fi
node scripts/chain-run.mjs diana
node scripts/diana-proof.mjs --record
