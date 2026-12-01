// Domain and CRS from Fhish Diana's input-verification release, 7515f677.
// The portable owner-limit format uses the older, application-independent ciphertext.
import init, { CompactCiphertextList, CompactPkeCrs, TfheCompactPublicKey, ZkComputeLoad } from "tfhe";
import { encodeAbiParameters, hexToBytes, keccak256, parseAbiParameters, toHex } from "viem";
import { publicKeyHash } from "../../scripts/kits/owner-limit.mjs";

const crsHash = "0x4fac98ee7b0d68bc5e43e14d2beed67180d35be8b50c02fa0831a0dc963d34d6";
const scheme = "fhish-tfhe-zkv2-1";
const domain = parseAbiParameters("string, uint256, address, address, address, uint8");
const sizeLimit = 1n << 30n;

async function pinnedBytes(path, hash) {
  const response = await fetch(path, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error("Diana encryption parameters are unavailable.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (keccak256(bytes) !== hash) throw Error("Diana encryption parameters differ from the pinned release.");
  return bytes;
}

export async function proveInputs(chainId, executor, owner, app, values) {
  const [keyBytes, crsBytes] = await Promise.all([
    pinnedBytes("/owner/public-key", publicKeyHash), pinnedBytes("/owner/crs", crsHash), init(),
  ]);
  const key = TfheCompactPublicKey.safe_deserialize(keyBytes, sizeLimit);
  let crs;
  try {
    crs = CompactPkeCrs.safe_deserialize(crsBytes, sizeLimit);
    return values.map(value => {
      const ty = typeof value === "boolean" ? 0 : 5;
      const metadata = keccak256(encodeAbiParameters(domain, [scheme, BigInt(chainId), executor, owner, app, ty]));
      const builder = CompactCiphertextList.builder(key);
      let proof;
      try {
        if (ty === 0) builder.push_boolean(value);
        else builder.push_u64(value);
        proof = builder.build_with_proof_packed(crs, hexToBytes(metadata), ZkComputeLoad.Verify);
        return { scheme, user: owner, app, ty, list: toHex(proof.safe_serialize(sizeLimit)) };
      } finally {
        proof?.free();
        builder.free();
      }
    });
  } finally {
    crs?.free();
    key.free();
  }
}
