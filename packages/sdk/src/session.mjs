// A signed session journal. Every tool call and supplier reply carries an ML-DSA-87 signature over
// keccak256(JSON.stringify([sessionId, index, kind, actor, text, extra])), the format the hosted desk,
// scripts/verify.mjs and Diana's pqcVerify precompile already check.
import { randomUUID } from "node:crypto";
import { keccak256, stringToHex, toHex } from "viem";
import { keypair, signed } from "../../../agent/negotiate.mjs";

export { keypair, signed };
export const keyHash = (keys) => keccak256(toHex(keys.publicKey));

export function createSession({ id = randomUUID(), onEvent } = {}) {
  const events = [];
  function record(keys, kind, actor, text, extra = {}) {
    const clean = JSON.parse(JSON.stringify(extra));
    const body = JSON.stringify([id, events.length, kind, actor, text, clean]);
    const event = { kind, actor, text, ...clean, auth: signed(keys, keccak256(stringToHex(body))) };
    events.push(event);
    onEvent?.(event);
    return event;
  }
  return { id, events, record };
}

// Offline check of the same digest and signature rules (the on-chain check is verifySessionOnChain).
export async function verifySession({ id, events }) {
  const { mldsa87 } = await import("@qorechain/pqc");
  const { hexToBytes } = await import("viem");
  const pinned = new Map();
  for (const [i, event] of events.entries()) {
    const { kind, actor, text, auth, ...extra } = event;
    const digest = keccak256(stringToHex(JSON.stringify([id, i, kind, actor, text, extra])));
    const key = pinned.get(actor) ?? auth.publicKey;
    if (digest !== auth.digest || key !== auth.publicKey ||
        !mldsa87.verify(hexToBytes(key), hexToBytes(digest), hexToBytes(auth.signature)))
      throw Error("Invalid signed message at index " + i);
    pinned.set(actor, key);
  }
  return { messages: events.length, actors: pinned.size };
}

// The same check through QoreChain Diana's ML-DSA precompile (read-only eth_call, no gas, no keys).
export async function verifySessionOnChain({ id, events }, { rpcUrl = "https://evm-testnet.qore.host" } = {}) {
  const { createPublicClient, http } = await import("viem");
  const { IQORE_PQC_ABI, PRECOMPILE_ADDRESSES, qorechainTestnet } = await import("@qorechain/evm");
  const pub = createPublicClient({ chain: qorechainTestnet, transport: http(rpcUrl) });
  const chainId = await pub.getChainId();
  if (chainId !== 9800) throw Error("Expected QoreChain Diana (chain 9800), got " + chainId);
  const blockNumber = await pub.getBlockNumber();
  const pinned = new Map();
  for (const [i, event] of events.entries()) {
    const { kind, actor, text, auth, ...extra } = event;
    const digest = keccak256(stringToHex(JSON.stringify([id, i, kind, actor, text, extra])));
    const key = pinned.get(actor) ?? auth.publicKey;
    const ok = digest === auth.digest && key === auth.publicKey && await pub.readContract({
      address: PRECOMPILE_ADDRESSES.pqcVerify.toLowerCase(), abi: IQORE_PQC_ABI, functionName: "pqcVerify",
      args: [key, auth.signature, digest], blockNumber,
    });
    if (!ok) throw Error("Diana pqcVerify rejected message " + i);
    pinned.set(actor, key);
  }
  return { chainId, block: Number(blockNumber), messages: events.length };
}
