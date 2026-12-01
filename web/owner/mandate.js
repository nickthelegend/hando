import { createPublicClient, encodeFunctionData, getAddress, http, parseAbi } from "viem";
import { qorechainTestnet } from "@qorechain/evm";
import { attestInput, verifyInput } from "../../vendor/fhish/packages/sdk/src/browser.js";
import archive from "../../docs/proof/hosted-mandate.json";
import deployment from "../../vendor/fhish/deployments/diana.json";
import { proveInputs } from "./input-proof.js";

const abi = parseAbi([
  "function owner() view returns(address)",
  "function fhishExecutor() view returns(address)",
  "function token() view returns(address)",
  "function supplierKey(address) view returns(bytes32)",
  "function configure((bytes32 handle,bytes proof) limit,(address payee,bytes32 signingKeyHash,bytes32 member,bytes proof)[] candidates)",
]);
export const pub = createPublicClient({ chain: qorechainTestnet, transport: http() });
export async function prepareMandate(address, ceiling, members, connectedOwner) {
  const app = getAddress(address);
  const read = (address, functionName, args) => pub.readContract({ address, abi, functionName, args });
  const [chainId, owner, executor, cash] = await Promise.all([
    pub.getChainId(), read(app, "owner"), read(app, "fhishExecutor"), read(app, "token"),
  ]);
  if (chainId !== 9800 || getAddress(executor) !== getAddress(deployment.executor) ||
      getAddress(cash) !== getAddress(archive.cash))
    throw Error("Enter a Diana HandoMandate using the released Fhish executor and paper token.");
  if (connectedOwner && getAddress(connectedOwner) !== getAddress(owner))
    throw Error("The connected account does not own this mandate.");
  const inputs = await proveInputs(chainId, executor, owner, app, [ceiling, ...members]);
  async function attest(input) {
    const sealed = await attestInput(location.origin + "/owner/relay", input);
    if (!await verifyInput(pub, executor, input, sealed)) throw Error("Invalid Diana input attestation.");
    return { handle: sealed.handle, proof: sealed.proof };
  }
  const limit = await attest(inputs[0]);
  const candidates = [];
  for (const [i, payee] of archive.payees.entries()) {
    const bit = await attest(inputs[i + 1]);
    const signingKeyHash = await read(archive.address, "supplierKey", [payee]);
    candidates.push({ payee, signingKeyHash, member: bit.handle, proof: bit.proof });
  }
  const data = encodeFunctionData({ abi, functionName: "configure", args: [limit, candidates] });
  await pub.call({ account: owner, to: app, data, value: 0n });
  return { chainId, from: owner, to: app, value: "0x0", data };
}
