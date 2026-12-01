// The fingerprint also binds the unsigned receipt links, timestamp and outcome to the published archive.
import { mldsa87 } from "@qorechain/pqc";
import { hexToBytes, keccak256, sha256, stringToBytes } from "viem";

import matrix from "../docs/proof/diana-matrix/index.json" with { type: "json" };

export const replayId = "bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150";
export const rejectedId = "51af31c8-d146-4f6a-8c34-a0817b722348";
const hashes = new Map([
  ...matrix.map(entry => [entry.id, entry.sha256]),
  [replayId, "0xa95fedf94b0397b0921c823b9a21afd84c64e0ad0876906cc69e98ddb89d87c1"],
  [rejectedId, "0xcfd40abaf2625225ac7ebbadd1dc627c4d6e167e8941aeef02af8b977bdf655b"],
]);

export function verifyRecording(bytes, id) {
  const run = JSON.parse(new TextDecoder().decode(bytes));
  if (!hashes.has(id) || run.id !== id || run.events?.length !== 13)
    throw Error("The recorded transcript is incomplete.");
  for (const [index, event] of run.events.entries()) {
    const {kind, actor, text, auth, ...fields} = event;
    const digest = keccak256(stringToBytes(JSON.stringify([run.id, index, kind, actor, text, fields])));
    if (!auth || auth.digest !== digest ||
        !mldsa87.verify(hexToBytes(auth.publicKey), hexToBytes(digest), hexToBytes(auth.signature)))
      throw Error("Signature verification failed for message " + (index + 1) + ".");
  }
  if (sha256(bytes) !== hashes.get(id)) throw Error("The recorded file differs from the published archive.");
  return run;
}
