// Build a store-only proposal locally using Diana's current authority and deposit parameters.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
const base = "https://api-testnet.qore.host";
async function get(path) {
  const r = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
  assert(r.ok, path + " returned HTTP " + r.status);
  return r.json();
}
const [gov, deposit, wasm, circuit] = await Promise.all([
  get("/cosmos/auth/v1beta1/module_accounts/gov"),
  get("/cosmos/gov/v1/params/deposit"),
  get("/cosmwasm/wasm/v1/codes/params"),
  get("/cosmos/circuit/v1/disable_list"),
]);
const authority = gov.account.base_account.address;
const store = "/cosmwasm.wasm.v1.MsgStoreCode";
assert.equal(wasm.params.code_upload_access.permission, "Nobody");
assert(circuit.disabled_list.includes(store));
const bytes = readFileSync(
  new URL("../artifacts/hando_mandate.wasm", import.meta.url),
);
const sha = createHash("sha256").update(bytes).digest("hex");
const packed = gzipSync(bytes, { level: 9 });
assert(gunzipSync(packed).equals(bytes));
console.log(JSON.stringify(
  {
    messages: [
      {
        "@type": "/cosmos.circuit.v1.MsgResetCircuitBreaker",
        authority,
        msg_type_urls: [store],
      },
      {
        "@type": store,
        sender: authority,
        wasm_byte_code: packed.toString("base64"),
        instantiate_permission: { permission: "Everybody", addresses: [] },
      },
      {
        "@type": "/cosmos.circuit.v1.MsgTripCircuitBreaker",
        authority,
        msg_type_urls: [store],
      },
    ],
    metadata: "",
    deposit: deposit.params.min_deposit.map((c) => c.amount + c.denom).join(
      ",",
    ),
    title: "Store the Hando purchasing mandate on Diana",
    summary:
      "Upload HandoMandate 0.1.0 for use with Fhish Native settlement and oracle instances. The owner escrows uqor and seals a ceiling and supplier eligibility values. The contract verifies signed orders and pays after two matching committee votes. Uncompressed Wasm SHA-256 " +
      sha + ". Restore the upload circuit breaker in the same proposal.",
    expedited: false,
  },
  null,
  2,
));
