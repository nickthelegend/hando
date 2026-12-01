// Check the signed hosted transcript against Diana's precompile at its original verification block.
import assert from "node:assert/strict";
import fs from "node:fs";
import { keccak256, parseAbi, stringToHex } from "viem";
import { clients } from "@fhish/node/src/lib.mjs";

const receipt = JSON.parse(fs.readFileSync("docs/proof/live-rejection.json"));
const run = JSON.parse(fs.readFileSync("docs/runs/" + receipt.id + ".json"));
const other = JSON.parse(fs.readFileSync("docs/proof/diana-checkout.json"));
const { pub } = clients("diana");
const blockNumber = BigInt(run.verification.block);
assert.equal(await pub.getChainId(), 9800);
const block = await pub.getBlock({ blockNumber });

const { kind, actor, text, auth, ...extra } = run.events[0];
const otherActor = run.events.find((event) => event.actor !== actor);
assert(otherActor && otherActor.auth.publicKey !== auth.publicKey);
function digest(session, index) {
  return keccak256(stringToHex(JSON.stringify([session, index, kind, actor, text, extra])));
}
assert.equal(digest(run.id, 0), auth.digest);
assert.notEqual(other.session, run.id);
const abi = parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]);
async function verify(signature, message) {
  return pub.readContract({
    address: "0x0000000000000000000000000000000000000a01",
    blockNumber, abi, functionName: "pqcVerify",
    args: [auth.publicKey, signature, message],
  });
}
const results = {
  original: await verify(auth.signature, auth.digest),
  replayInOtherSession: await verify(auth.signature, digest(other.session, 0)),
  replayAtAnotherIndex: await verify(auth.signature, digest(run.id, 1)),
  otherActorsSignature: await verify(otherActor.auth.signature, auth.digest),
};
assert.deepEqual(results, {
  original: true, replayInOtherSession: false, replayAtAnotherIndex: false, otherActorsSignature: false,
});
console.log(JSON.stringify({
  chainId: 9800, block: Number(blockNumber), blockHash: block.hash, session: run.id,
  otherSession: other.session, results,
}, null, 2));
