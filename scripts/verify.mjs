import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  createPublicClient,
  http,
  keccak256,
  stringToHex,
} from "viem";
import { NETWORKS } from "@fhish/node/src/lib.mjs";
import { IQORE_PQC_ABI, PRECOMPILE_ADDRESSES, qorechainTestnet } from "@qorechain/evm";

export async function verifyMessages(run, network = "diana") {
  const pub = createPublicClient({
    chain: network === "diana" ? qorechainTestnet : undefined,
    transport: http(NETWORKS[network].rpc),
  });
  if ((await pub.getChainId()) !== NETWORKS[network].chainId)
    throw Error("RPC chain mismatch");
  const blockNumber = await pub.getBlockNumber();
  const actors = new Map();
  let count = 0;
  for (const [i, event] of run.events.entries()) {
    if (!["offer", "tool"].includes(event.kind))
      throw Error("Unrecognized message at index " + i);
    const { kind, actor, text, auth, ...extra } = event;
    const digest = keccak256(
      stringToHex(JSON.stringify([run.id, i, kind, actor, text, extra])),
    );
    const pinned = actors.get(actor) ?? auth.publicKey;
    if (
      digest !== auth.digest ||
      pinned !== auth.publicKey ||
      !(await pub.readContract({
        address: PRECOMPILE_ADDRESSES.pqcVerify.toLowerCase(),
        blockNumber,
        abi: IQORE_PQC_ABI,
        functionName: "pqcVerify",
        args: [pinned, auth.signature, digest],
      }))
    )
      throw Error("Invalid signed message at index " + i);
    actors.set(actor, pinned);
    count++;
  }
  if (!count) throw Error("No signed messages");
  return {
    network,
    chainId: NETWORKS[network].chainId,
    block: Number(blockNumber),
    messages: count,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const file = process.argv[2];
  const run = JSON.parse(readFileSync(file));
  run.verification = await verifyMessages(run, process.argv[3]);
  writeFileSync(file, JSON.stringify(run, null, 2) + "\n");
  console.log(run.verification);
}
