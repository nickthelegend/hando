import assert from "node:assert/strict";
import { parseAbi, keccak256 } from "viem";
import { clients, verifyDigest } from "@fhish/node/src/lib.mjs";
import { filesFor, identity } from "./identity.mjs";
import { openWindow } from "../scripts/window.mjs";
import { sendEvm } from "../scripts/diana-session.mjs";
import { nativeMax, relayMax } from "./budget.mjs";
const oracleAbi = parseAbi([
  "function fulfill(uint256,uint64,bytes32,uint64,bytes32[],uint8[],bytes[],bytes[])",
  "function decryptionDigest(uint256,bytes32,bytes32,uint64) view returns(bytes32)",
  "function requests(uint256) view returns(bytes32,address,bytes4,uint64,bool)",
]);
const committeeAbi = parseAbi([
  "function nodeKeyHash(uint256) view returns(bytes32)",
]);
export function receiptSigner() {
  const files = filesFor("receipt"),
    { key } = identity(false, files);
  return { files, client: clients("diana", key) };
}
export async function relayCheck(log, dep, ctx, info) {
  const run = log.data,
    check = run.receipt.check,
    id = BigInt(check.id);
  if (run.relay?.attempted || !info?.batchId) return;
  const { pub, account } = ctx.client,
    oracle = { address: dep.oracle, abi: oracleAbi };
  const req = await pub.readContract({
    ...oracle,
    functionName: "requests",
    args: [id],
  });
  assert.equal(req[0], check.handle);
  assert.equal(req[1].toLowerCase(), run.deployment.address.toLowerCase());
  if (req[4]) return;
  const signatures = await Promise.all(
    [0, 1, 2]
      .map(async (node) => {
        const base = ctx.nodeUrls?.[node] ?? ("http://node" + node + ":" + (8710 + node));
        const get = async (route) => {
          const r = await fetch(base + route, {
            signal: AbortSignal.timeout(4500),
          });
          return r.ok ? r.json() : null;
        };
        const sig = await get("/signature/req-" + id);
        if (
          !sig ||
          sig.node !== node ||
          String(sig.id) !== check.id ||
          sig.digest !== info.postedDigest ||
          !["0", "1"].includes(String(sig.plaintext))
        )
          return null;
        const status = await get("/status");
        const key = status?.mldsaPublicKey;
        if (
          !key ||
          keccak256(key) !==
            (await pub.readContract({
              address: dep.committee,
              abi: committeeAbi,
              functionName: "nodeKeyHash",
              args: [BigInt(node)],
            }))
        )
          return null;
        const digest = await pub.readContract({
          ...oracle,
          functionName: "decryptionDigest",
          args: [id, check.handle, sig.digest, BigInt(sig.plaintext)],
        });
        return verifyDigest(key, digest, sig.sig) ? { ...sig, key } : null;
      })
      .map((p) => p.catch(() => null)),
  );
  const quorum = ["0", "1"]
    .map(value => signatures.filter(s => s && String(s.plaintext) === value))
    .find(group => group.length >= 2)?.slice(0, 2);
  if (!quorum) return;
  // Recovery never repeats a possibly-broadcast native window or EVM transaction.
  run.relay = { attempted: true };
  log.save();
  run.relay.window = await openWindow(
    ctx.files,
    account.address,
    [dep.oracle],
    1,
    120,
    nativeMax,
  );
  log.save();
  if (
    (
      await pub.readContract({
        ...oracle,
        functionName: "requests",
        args: [id],
      })
    )[4]
  )
    return;
  run.relay.tx = await sendEvm(
    ctx.client,
    {
      ...oracle,
      functionName: "fulfill",
      args: [
        id,
        BigInt(quorum[0].plaintext),
        info.postedDigest,
        BigInt(info.batchId),
        info.proof,
        quorum.map((s) => s.node),
        quorum.map((s) => s.key),
        quorum.map((s) => s.sig),
      ],
    },
    relayMax,
  );
  log.save();
}
