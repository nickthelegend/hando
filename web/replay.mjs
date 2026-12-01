// The fingerprint also binds the unsigned receipt links, timestamp and outcome to the published archive.
import { mldsa87 } from "@qorechain/pqc";
import { hexToBytes, keccak256, sha256, stringToBytes } from "viem";

export const replayId = "bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150";
const archiveHash = "0xa95fedf94b0397b0921c823b9a21afd84c64e0ad0876906cc69e98ddb89d87c1";

export function verifyRecording(bytes) {
  const run = JSON.parse(new TextDecoder().decode(bytes));
  if (run.id !== replayId || run.events?.length !== 13)
    throw Error("The recorded transcript is incomplete.");
  for (const [index, event] of run.events.entries()) {
    const {kind, actor, text, auth, ...fields} = event;
    const digest = keccak256(stringToBytes(JSON.stringify([run.id, index, kind, actor, text, fields])));
    if (!auth || auth.digest !== digest ||
        !mldsa87.verify(hexToBytes(auth.publicKey), hexToBytes(digest), hexToBytes(auth.signature)))
      throw Error("Signature verification failed for message " + (index + 1) + ".");
  }
  if (sha256(bytes) !== archiveHash) throw Error("The recorded file differs from the published archive.");
  return run;
}
