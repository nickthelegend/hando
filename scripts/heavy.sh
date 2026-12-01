#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
if [[ ! -d ../../.locks ]]; then exec "$@"; fi
lock=../../.locks/heavy
while ! mkdir "$lock" 2>/dev/null; do
  owner=$(cat "$lock/pid" 2>/dev/null || true)
  if [[ "$owner" =~ ^[0-9]+$ ]] && ! kill -0 "$owner" 2>/dev/null && [[ "$(cat "$lock/pid" 2>/dev/null)" == "$owner" ]]; then
    rm -rf "$lock"
    continue
  fi
  sleep 30
done
echo $$ > "$lock/pid"
release() { if [[ "$(cat "$lock/pid" 2>/dev/null)" == "$$" ]]; then rm -rf "$lock"; fi; }
trap release EXIT
trap 'exit 130' INT TERM
"$@"
