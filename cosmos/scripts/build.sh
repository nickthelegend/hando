#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CARGO_TARGET_DIR:?set an absolute Cargo target directory}"
export RUSTFLAGS="-C target-cpu=mvp -C link-arg=-zstack-size=1048576"
cargo build --locked --release --lib --target wasm32-unknown-unknown
mkdir -p artifacts
wasm-opt "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/hando_mandate.wasm" \
  -O2 --enable-bulk-memory --llvm-memory-copy-fill-lowering --strip-debug --strip-producers \
  -o artifacts/hando_mandate.wasm
(cd artifacts && shasum -a 256 hando_mandate.wasm > checksums.txt)
