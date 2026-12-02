#!/bin/bash
# Hando workstation entry point. All paths refer to files; secrets stay in their respective processes.
set -euo pipefail
cd "$(dirname "$0")/../.."
action=${1:-start}
name=${2:-recorder}
[[ "$name" =~ ^[a-zA-Z0-9_-]+$ ]] || { echo "Use a simple session directory name."; exit 2; }
export HANDO_OWNER_STATE="${HANDO_BUYER_HOME:-.diana/buyer-agent}/$name"
export HANDO_BUYER_STATE="$HANDO_OWNER_STATE/chat"
export HANDO_BUYER_MANIFEST="$HANDO_OWNER_STATE/manifest.json"
export BB_DIANA_CONFIG="${BB_DIANA_CONFIG:-.diana/hando-operator-config.json}"
export HANDO_SUPPLIER_SEED_FILES="${HANDO_SUPPLIER_SEED_FILES:-.diana/supplier-0.pq,.diana/supplier-1.pq,.diana/supplier-2.pq}"
case "$action" in
  rotate)
    next=${3:?Supply the new session name}
    [[ "$next" =~ ^[a-zA-Z0-9_-]+$ && "$next" != "$name" ]] || { echo "Choose a distinct session directory."; exit 2; }
    node --input-type=module - <<'JS'
import fs from "node:fs";
import path from "node:path";
const manifest=JSON.parse(fs.readFileSync(process.env.HANDO_BUYER_MANIFEST));
const file=path.join(process.env.HANDO_BUYER_STATE,manifest.address.toLowerCase()+".json");
if(fs.existsSync(file)){
  const run=JSON.parse(fs.readFileSync(file));
  if(!run.finished || run.check && !run.result?.committeeReceipt) throw Error("A purchase is pending. Finish it before rotating the authenticator.");
}
JS
    "$0" revoke "$name"
    exec "$0" prepare "$next" ;;
  verify)
    session=$(node --input-type=module -e 'import fs from "node:fs"; import path from "node:path"; const m=JSON.parse(fs.readFileSync(process.env.HANDO_BUYER_MANIFEST));console.log(path.join(process.env.HANDO_BUYER_STATE,m.address.toLowerCase()+".json"));')
    exec node scripts/verify-receipt.mjs --run "$session" ;;
  check) exec node examples/buyer-agent/check.mjs ;;
  prepare|deploy|seal|revoke)
    export HANDO_HOST_POLICY="${HANDO_HOST_POLICY:-.diana/host-policy.json}"
    task="$action"
    if [[ "$task" == prepare ]]; then task=configure; fi
    exec scripts/heavy.sh node examples/buyer-agent/configure.mjs "$task" ;;
  start|relay)
    HANDO_AGENT_KEY_FILE=${HANDO_AGENT_KEY_FILE:-$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.env.BB_DIANA_CONFIG)).agent.evmKeyFile)')}
    HANDO_AGENT_PQ_SEED_FILE=${HANDO_AGENT_PQ_SEED_FILE:-$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.env.BB_DIANA_CONFIG)).agent.pqSeedFile)')}
    export HANDO_AGENT_KEY_FILE HANDO_AGENT_PQ_SEED_FILE
    unset BB_DIANA_CONFIG HANDO_HOST_POLICY HANDO_OWNER_STATE
    if [[ "$action" == relay ]]; then exec node scripts/relay-buyer-agent.mjs; fi
    exec node examples/buyer-agent/server.mjs ;;
  *) echo "Usage: run.sh check|prepare|seal|start|relay|verify|revoke SESSION, or rotate PREVIOUS NEXT"; exit 2 ;;
esac
