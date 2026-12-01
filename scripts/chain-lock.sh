#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
if [[ ! -d ../../.locks ]]; then exec "$@"; fi
lock=../../.locks/chain
marker="blind-buyer pid=$$"
while ! mkdir "$lock" 2>/dev/null; do
  owner=$(cat "$lock/owner" 2>/dev/null || true)
  if [[ "$owner" =~ pid=([1-9][0-9]*) ]] && ! kill -0 "${BASH_REMATCH[1]}" 2>/dev/null && [[ "$(cat "$lock/owner" 2>/dev/null)" == "$owner" ]]; then
    rm -rf "$lock"
    continue
  fi
  sleep 30
done
echo "$marker" > "$lock/owner"
release() { if [[ "$(cat "$lock/owner" 2>/dev/null)" == "$marker" ]]; then rm -rf "$lock"; fi; }
trap release EXIT
trap 'exit 130' INT TERM
"$@"
