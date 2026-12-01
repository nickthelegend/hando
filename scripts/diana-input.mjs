// Port of Fhish's public Diana compact-PKE input protocol for the browser and Node.
import { encodeAbiParameters, hexToBytes, keccak256, parseAbiParameters, toHex } from "viem";
import { attestInput, verifyInput } from "../vendor/fhish/packages/sdk/src/client.js";
import { publicKeyHash } from "./kits/owner-limit.mjs";

export const inputScheme = "fhish-tfhe-zkv2-1";
const crsHash = "0x4fac98ee7b0d68bc5e43e14d2beed67180d35be8b50c02fa0831a0dc963d34d6";
const fields = parseAbiParameters("string, uint256, address, address, address, uint8");
const sizeLimit = 1n << 30n;

async function pinnedBytes(url, digest) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error("Diana encryption parameters are unavailable.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (keccak256(bytes) !== digest) throw Error("Diana encryption parameters differ from the pinned release.");
  return bytes;
}

export async function dianaProofKeys(keyUrl, crsUrl) {
  const [key, crs] = await Promise.all([pinnedBytes(keyUrl, publicKeyHash), pinnedBytes(crsUrl, crsHash)]);
  return { key, crs };
}

export function proveDianaInput(wasm, keys, {chainId, executor, user, app}, ty, value) {
  if (Number(chainId) !== 9800 || ![0, 5].includes(ty)) throw Error("Expected a public Diana bool or uint64 input.");
  const metadata = keccak256(encodeAbiParameters(fields, [inputScheme, BigInt(chainId), executor, user, app, ty]));
  const key = wasm.TfheCompactPublicKey.safe_deserialize(keys.key, sizeLimit);
  let crs, builder, proof;
  try {
    crs = wasm.CompactPkeCrs.safe_deserialize(keys.crs, sizeLimit);
    builder = wasm.CompactCiphertextList.builder(key);
    if (ty === 0) {
      if (typeof value !== "boolean") throw Error("Diana membership must be a Boolean.");
      builder.push_boolean(value);
    } else {
      const amount = BigInt(value);
      if (amount < 0n || amount >= 2n ** 64n) throw Error("Diana input exceeds uint64 range.");
      builder.push_u64(amount);
    }
    proof = builder.build_with_proof_packed(crs, hexToBytes(metadata), wasm.ZkComputeLoad.Verify);
    return { scheme: inputScheme, user, app, ty, list: toHex(proof.safe_serialize(sizeLimit)) };
  } finally {
    proof?.free();
    builder?.free();
    crs?.free();
    key.free();
  }
}

export async function attestDianaInput(pub, relayer, executor, input) {
  if (input.scheme !== inputScheme) throw Error("A mandate-bound Diana input proof is required.");
  const attestation = await attestInput(relayer, input);
  if (!await verifyInput(pub, executor, input, attestation)) throw Error("Invalid Diana input attestation.");
  return attestation;
}
