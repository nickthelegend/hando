// Recheck the archived qorechain-devnet observations using only committed files.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const read = (name) => readFileSync(new URL(name, import.meta.url));
const evidence = JSON.parse(read("../docs/proof/native-validator.json"));
const wasm = read("artifacts/hando_mandate.wasm");
const hash = createHash("sha256").update(wasm).digest("hex");
const manifest = read("artifacts/checksums.txt").toString().trim();
assert.equal(manifest, hash + "  hando_mandate.wasm", "Release checksum mismatch");
assert.equal(evidence.chainId, "qorechain-devnet", "Wrong evidence network");
assert.deepEqual(evidence.hando, { codeId: "2", sha256: hash }, "Stored Hando code differs from release");

const proposal = JSON.parse(read("proposal.json"));
const stores = proposal.messages.filter(m => m["@type"] === "/cosmwasm.wasm.v1.MsgStoreCode");
assert.equal(stores.length, 1, "Expected one proposed Wasm upload");
assert(gunzipSync(Buffer.from(stores[0].wasm_byte_code, "base64")).equals(wasm), "Proposal contains different Wasm");

const steps = [
  "register owner", "fund local agent", "register agent", "open expiring agent window",
  "store Fhish", "store Hando", "instantiate settlement", "instantiate oracle",
];
const cases = [
  { label: "over ceiling", price: 9, paid: "0" },
  { label: "at ceiling", price: 8, paid: "8" },
];
assert.equal(evidence.purchases.length, cases.length);
const contracts = new Set();
for (const [index, { label, price, paid }] of cases.entries()) {
  const purchase = evidence.purchases[index];
  assert.equal(purchase.label, label);
  assert.equal(purchase.price, price, label + " quote");
  assert.equal(purchase.paid, paid, label + " committee outcome");
  assert.equal(purchase.bankDelta, paid, label + " supplier bank delta");
  assert.match(purchase.source, /^qor1[023456789acdefghjklmnpqrstuvwxyz]{58}$/);
  contracts.add(purchase.source);
  assert.match(purchase.handle, /^[1-9]\d*$/);
  steps.push("instantiate " + label);
  for (const action of ["prepare input 0", "prepare input 1", "prepare input 2", "configure",
    "verify supplier offer", "signed order", "batch", "vote 0", "vote 1"]) {
    steps.push(label + " " + action);
  }
}
assert.equal(contracts.size, cases.length, "Expected separate escrow contracts");

const txs = evidence.transactions;
assert.deepEqual(txs.map(tx => tx.step), steps, "Missing or out-of-order validator transaction");
assert.equal(new Set(txs.map(tx => tx.tx)).size, steps.length, "Repeated transaction");
let previousHeight = 0;
for (const tx of txs) {
  assert.match(tx.tx, /^[A-F0-9]{64}$/);
  assert.match(tx.gasUsed, /^[1-9]\d*$/);
  assert(Number.isSafeInteger(tx.height) && tx.height > previousHeight, "Invalid block height for " + tx.step);
  previousHeight = tx.height;
}
const grant = txs.find(tx => tx.step === "open expiring agent window");
assert.deepEqual(evidence.expiredWindow, {
  tx: grant.tx, opened: String(grant.height), expires: String(grant.height + 8), used: "0", live: false,
}, "Expired window differs from its recorded grant");
assert(txs.find(tx => tx.step === "store Fhish").height > Number(evidence.expiredWindow.expires));

console.log("PASS · private-validator archive · " + evidence.chainId + " · " + txs.length + " transaction records");
console.log("Hando code 2 · release, proposal and recorded store SHA-256 " + hash);
for (const p of evidence.purchases)
  console.log(p.label + " · quote " + p.price + " uqor · receipt " + p.paid + " · bank delta " + p.bankDelta);
console.log("Agent window · expired unused at height " + evidence.expiredWindow.expires);
