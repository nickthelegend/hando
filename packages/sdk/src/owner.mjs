// Owner side. The ceiling and the allowlist are encrypted in the caller's own process (Node or browser)
// with Fhish's Diana public key, proven with scheme fhish-tfhe-zkv2-1, bound to (owner, mandate) and
// attested by the Fhish gateway. The result is the configure call for HandoMandate; the owner signs it.
import { createPublicClient, encodeFunctionData, getAddress, http, parseAbi } from "viem";
import { attestDianaInput, dianaProofKeys, inputScheme, proveDianaInput } from "../../../scripts/diana-input.mjs";

export { inputScheme };
export const DIANA = {
  chainId: 9800,
  rpcUrl: "https://evm-testnet.qore.host",
  gateway: "https://fhish-api.201-18-198-162.sslip.io",
  executor: "0x837f8277c539211ab45316381c61dc2f372a4b76",
};
const abi = parseAbi([
  "function owner() view returns(address)",
  "function fhishExecutor() view returns(address)",
  "function configure((bytes32 handle,bytes proof) limit,(address payee,bytes32 signingKeyHash,bytes32 member,bytes proof)[] candidates)",
]);

/**
 * Seal a spending ceiling and a supplier allowlist for one HandoMandate.
 * @param {object} o
 * @param {string} o.mandate deployed, unconfigured HandoMandate address
 * @param {bigint|number|string} o.ceiling whole units; stays in this process and leaves only as a TFHE ciphertext
 * @param {Array<{payee:string, keyHash:string}>} o.suppliers public roster (2 or 3), each with its ML-DSA-87 key hash
 * @param {string[]} o.allowedSuppliers payees (or roster names) the agent may pay; encrypted as one bit per supplier
 * @param {object} [o.tfhe] an initialized `tfhe` wasm module in browsers; Node loads `node-tfhe`
 * @param {boolean} [o.simulate] eth_call the configure transaction from the owner first (default true)
 * @returns {Promise<{chainId:number, from:string, to:string, value:"0x0", data:string, scheme:string, simulated:boolean}>}
 */
export async function sealBudget({ mandate, ceiling, suppliers, allowedSuppliers, nativeCap, tfhe, simulate = true,
  rpcUrl = DIANA.rpcUrl, gateway = DIANA.gateway, keyUrl, crsUrl, pub }) {
  const amount = BigInt(ceiling);
  if (amount < 0n || amount >= 2n ** 64n) throw Error("The ceiling must be a whole number from 0 to 2^64-1.");
  if (!Array.isArray(suppliers) || suppliers.length < 2 || suppliers.length > 3)
    throw Error("A HandoMandate roster has 2 or 3 suppliers.");
  const allowed = new Set((allowedSuppliers ?? []).map((x) => String(x).toLowerCase()));
  const members = suppliers.map((s) => allowed.has(String(s.payee).toLowerCase()) || allowed.has(String(s.name).toLowerCase()));
  pub ??= createPublicClient({ transport: http(rpcUrl) });
  const app = getAddress(mandate);
  const read = (functionName) => pub.readContract({ address: app, abi, functionName });
  const [chainId, owner, executor] = await Promise.all([pub.getChainId(), read("owner"), read("fhishExecutor")]);
  if (chainId !== DIANA.chainId && chainId !== DEVCHAIN)
    throw Error("sealBudget targets QoreChain Diana (9800) or a local Fhish devchain (98000); got chain " + chainId);
  let nativeMessages;
  if (nativeCap) {
    if (chainId !== DIANA.chainId) throw Error("Native spending requires Diana chain 9800.");
    await pub.readContract({ address: app, abi: parseAbi(["function reservedBacking(bytes32) view returns(uint256)"]),
      functionName: "reservedBacking", args: ["0x" + "00".repeat(32)] });
    const { nativeCapMessages } = await import("./native.mjs");
    nativeMessages = await nativeCapMessages({ ...nativeCap, owner, mandate: app });
  }
  const wasm = tfhe ?? (await import("node-tfhe"));
  const context = { chainId, executor, user: owner, app };
  let attest;
  if (chainId === DEVCHAIN) {
    // The local Fhish devchain gateway takes unproven compact lists (its executor checks the gateway signature).
    const key = await bytes(keyUrl ?? gateway + "/keys/public");
    attest = async (ty, value) => {
      const list = compactList(wasm, key, ty, value);
      const r = await fetch(gateway + "/input", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ty, list, user: owner, app }), signal: AbortSignal.timeout(60_000) });
      const j = await r.json();
      if (!r.ok) throw Error("The Fhish gateway refused the input: " + j.error);
      return { handle: j.handle, proof: j.proof };
    };
  } else {
    const keys = await dianaProofKeys(keyUrl ?? gateway + "/keys/public", crsUrl ?? gateway + "/keys/crs");
    attest = async (ty, value) => {
      const { handle, proof } = await attestDianaInput(pub, gateway, executor, proveDianaInput(wasm, keys, context, ty, value));
      return { handle, proof };
    };
  }
  const limit = await attest(5, amount);
  const candidates = [];
  for (const [i, s] of suppliers.entries()) {
    const bit = await attest(0, members[i]);
    candidates.push({ payee: getAddress(s.payee), signingKeyHash: s.keyHash, member: bit.handle, proof: bit.proof });
  }
  const data = encodeFunctionData({ abi, functionName: "configure", args: [limit, candidates] });
  if (simulate) await pub.call({ account: owner, to: app, data, value: 0n });
  return { ...(nativeMessages && { nativeMessages }), chainId, from: owner, to: app, value: "0x0", data, scheme: chainId === DEVCHAIN ? "fhish-devchain" : inputScheme, simulated: simulate };
}

const DEVCHAIN = 98000;
async function bytes(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw Error("Fhish public key unavailable at " + url);
  return new Uint8Array(await r.arrayBuffer());
}
function compactList(wasm, keyBytes, ty, value) {
  const limit = 1n << 30n;
  const key = wasm.TfheCompactPublicKey.safe_deserialize(keyBytes, limit);
  let builder, list;
  try {
    builder = wasm.CompactCiphertextList.builder(key);
    if (ty === 0) builder.push_boolean(Boolean(value));
    else builder.push_u64(BigInt(value));
    list = builder.build();
    return "0x" + Buffer.from(list.safe_serialize(limit)).toString("hex");
  } finally {
    list?.free();
    builder?.free();
    key.free();
  }
}
