import { createPublicClient, encodeFunctionData, getAddress, http, keccak256, parseAbi } from "viem";
import { qorechainTestnet } from "@qorechain/evm";
import { attestInput, encrypt, verifyInput } from "../../vendor/fhish/packages/sdk/src/browser.js";
import archive from "../../docs/proof/hosted-mandate.json";
import deployment from "../../vendor/fhish/deployments/diana.json";
import { publicKeyHash, verifyOwnerLimit } from "../../scripts/kits/owner-limit.mjs";

const abi = parseAbi([
  "function owner() view returns(address)",
  "function fhishExecutor() view returns(address)",
  "function token() view returns(address)",
  "function supplierKey(address) view returns(bytes32)",
  "function configure((bytes32 handle,bytes proof) limit,(address payee,bytes32 signingKeyHash,bytes32 member,bytes proof)[] candidates)",
]);
export const pub = createPublicClient({ chain: qorechainTestnet, transport: http() });
export async function prepareMandate(seal, owner, address, members) {
  const app = getAddress(address);
  const list = await verifyOwnerLimit(seal, owner);
  const read = (address, functionName, args) => pub.readContract({ address, abi, functionName, args });
  const [id, actualOwner, executor, cash] = await Promise.all([
    pub.getChainId(), read(app, "owner"), read(app, "fhishExecutor"), read(app, "token"),
  ]);
  if (id !== 9800 || getAddress(actualOwner) !== getAddress(owner) ||
      getAddress(executor) !== getAddress(deployment.executor) || getAddress(cash) !== getAddress(archive.cash))
    throw Error("Enter your own Hando mandate using the Diana Fhish executor and paper token.");
  const response = await fetch("/owner/public-key", { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error("Diana encryption key unavailable.");
  const key = new Uint8Array(await response.arrayBuffer());
  if (keccak256(key) !== publicKeyHash) throw Error("The encryption key changed.");
  async function attest(ty, list) {
    const input = { user: owner, app, ty, list };
    const sealed = await attestInput(location.origin + "/owner/relay", input);
    if (!await verifyInput(pub, executor, input, sealed)) throw Error("Invalid Diana input attestation.");
    return { handle: sealed.handle, proof: sealed.proof };
  }
  const limit = await attest(5, list);
  const candidates = [];
  for (const [i, payee] of archive.payees.entries()) {
    const bit = await attest(0, await encrypt(key, members[i]));
    const signingKeyHash = await read(archive.address, "supplierKey", [payee]);
    candidates.push({ payee, signingKeyHash, member: bit.handle, proof: bit.proof });
  }
  const call = { abi, functionName: "configure", args: [limit, candidates] };
  await pub.simulateContract({ ...call, account: owner, address: app });
  return { from: owner, to: app, data: encodeFunctionData(call) };
}
