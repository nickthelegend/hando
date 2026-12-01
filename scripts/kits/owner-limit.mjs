// Portable, owner-signed TFHE input. Only the owner process later binds it to a mandate.
import { keccak256 } from "viem";
import { toQorAddress } from "@qorechain/evm/window";
import { verifyMessageWithChain } from "@qorechain/qoresign/network";

export const network = "qorechain-diana";
export const publicKeyHash = "0x893619348b196f65ad60dba4779de88b8c3804dec8dd56d87a91d8a4fc5e8e3f";
export const schema = "hando.owner-limit.v1";

export function sealMessage(owner, list) {
  return [
    "Hando sealed spending limit v1",
    "Network: " + network,
    "Owner: " + toQorAddress(owner),
    "Diana encryption key: " + publicKeyHash,
    "Encrypted uint64: " + keccak256(list),
  ].join("\n");
}

export async function verifyOwnerLimit(seal, owner) {
  if (seal?.schema !== schema || seal.network !== network || seal.publicKeyHash !== publicKeyHash ||
      seal.owner !== toQorAddress(owner) || typeof seal.list !== "string" || seal.list.length > 1024 * 1024 ||
      !/^0x(?:[a-f0-9]{2})+$/.test(seal.list))
    throw Error("The sealed limit does not match this Diana owner or encryption key.");
  const { possessionProven } = await verifyMessageWithChain({
    rest: "https://api-testnet.qore.host", chainId: network, signer: seal.owner,
    data: sealMessage(owner, seal.list), signature: seal.signature,
  });
  if (!possessionProven) throw Error("Diana has not confirmed possession of this owner’s post-quantum key.");
  return seal.list;
}
