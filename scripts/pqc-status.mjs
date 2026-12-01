// Read Diana's four-field status at the recorded checkout block. Only key hashes enter the report.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPublicClient, http, keccak256, parseAbi, zeroAddress } from "viem";
import { PRECOMPILE_ADDRESSES, qorechainTestnet } from "@qorechain/evm";
const read = path => JSON.parse(readFileSync(path, "utf8"));
const archive = read("docs/proof/diana-checkout.json");
const run = read("docs/runs/" + archive.session + ".json");
const { accounts } = read("docs/proof/diana-accounts.json");
const client = createPublicClient({ chain: qorechainTestnet, transport: http() });
assert.equal(await client.getChainId(), 9800);
const blockNumber = BigInt(run.verification.block);
const abi = parseAbi(["function pqcKeyStatus(address) view returns(bool registered,uint8 algorithmId,bytes publicKey,bool possessionProven)"]);
const actors = {};
for (const [name, address] of [["owner", accounts.owner.hex], ["agent", accounts.agent.hex], ["unregistered", zeroAddress]]) {
  const [registered, algorithmId, key, possessionProven] = await client.readContract({
    address: PRECOMPILE_ADDRESSES.pqcKeyStatus.toLowerCase(), abi, functionName: "pqcKeyStatus", args: [address], blockNumber,
  });
  assert.equal(registered, name !== "unregistered");
  assert.equal(possessionProven, registered);
  if (registered) {
    assert.equal(algorithmId, 1);
    assert.equal((key.length - 2) / 2, 2592);
  }
  if (name === "agent") assert.equal(key.toLowerCase(), run.events.find(e => e.kind === "tool").auth.publicKey.toLowerCase());
  actors[name] = { address, registered, algorithmId, possessionProven, keyHash: registered ? keccak256(key) : null };
}
console.log(JSON.stringify({ chainId: 9800, block: Number(blockNumber), actors }, null, 2));
