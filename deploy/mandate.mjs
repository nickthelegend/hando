// One-time operator setup. Only public deployment data leaves this machine.
import fs from "node:fs";
import assert from "node:assert/strict";
import * as wasm from "node-tfhe";
import { parseAbi } from "viem";
import { clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { attestDianaInput, dianaProofKeys, inputScheme, proveDianaInput } from "../scripts/diana-input.mjs";
import { openWindow } from "../scripts/window.mjs";
import { checkoutJournal, sendEvm } from "../scripts/diana-session.mjs";

const read = (f) => JSON.parse(fs.readFileSync(f));
const { owner, payees } = read(
  process.env.BB_DIANA_CONFIG || ".diana/config.json",
);
const policy = process.env.HANDO_HOST_POLICY || ".diana/host-policy.json";
assert(fs.existsSync(policy), "Setup required · provide the owner’s private hosted policy file");
const { ceiling, members } = read(policy);
assert(
  (typeof ceiling === "string" && /^[0-9]+$/.test(ceiling) || Number.isSafeInteger(ceiling)) &&
    BigInt(ceiling) >= 0n && BigInt(ceiling) < 2n ** 64n,
  "Hosted policy requires an unsigned 64-bit ceiling",
);
assert(Array.isArray(members) && members.length === payees.length &&
  members.every((bit) => typeof bit === "boolean"), "Hosted policy requires a membership bit per payee");
const identity = read(".diana/vps-public.json");
const artifact = read("out/JudgeDesk.sol/JudgeDesk.json");
const dep = loadDeployment("diana"),
  cash = dep.useCases.Native;
const signer = clients(
  "diana",
  fs.readFileSync(owner.evmKeyFile, "utf8").trim(),
);
const { pub, account } = signer;
assert.equal(await pub.getChainId(), 9800);
const relayer =
  process.env.BB_RELAYER || "https://fhish-api.201-18-198-162.sslip.io";
const state = await (await fetch(relayer + "/status")).json();
assert.equal(state.executor.toLowerCase(), dep.executor.toLowerCase());
assert.equal(state.inputProofScheme, inputScheme);
const keys = await dianaProofKeys(relayer + "/keys/public", relayer + "/keys/crs");
const { once } = checkoutJournal(".diana/host-mandate.json");
async function mined(hash) {
  const r = await pub.waitForTransactionReceipt({ hash });
  assert.equal(r.status, "success", hash);
  return r;
}
await once("creationWindow", () =>
  openWindow(owner, account.address, [], 1, 200),
);
const creation = await once("creation", () =>
  sendEvm(signer, {
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
    args: [cash, identity.agent.hex, identity.keyHash],
  }),
);
const address = (await mined(creation)).contractAddress;
await once("configurationWindow", () =>
  openWindow(owner, account.address, [address, cash], 2, 480),
);
async function seal(ty, value) {
  const input = proveDianaInput(wasm, keys, {chainId: dep.chainId, executor: dep.executor, user: account.address, app: address}, ty, value);
  return attestDianaInput(pub, relayer, dep.executor, input);
}
const limit = await once("limit", () => seal(5, ceiling));
const roster = [];
for (const [i, payee] of payees.entries()) {
  const { handle, proof } = await once("member" + i, () => seal(0, members[i]));
  roster.push({
    payee,
    member: handle,
    proof,
    signingKeyHash: identity.suppliers[i],
  });
}
const configuration = await once("configuration", () =>
  sendEvm(signer, {
    abi: artifact.abi,
    address,
    functionName: "configure",
    args: [limit, roster],
  }),
);
await mined(configuration);
const tokenAbi = parseAbi([
  "function unit() view returns(uint256)",
  "function wrap(address,uint256) payable",
]);
const unit = await pub.readContract({
  address: cash,
  abi: tokenAbi,
  functionName: "unit",
});
const value = 1024n * unit;
assert(value <= 2000000000000000n);
const wrap = await once("wrap", () =>
  sendEvm(signer, {
    address: cash,
    abi: tokenAbi,
    functionName: "wrap",
    args: [address, value],
    value,
  }),
);
await mined(wrap);
fs.mkdirSync("docs/proof", { recursive: true });
fs.writeFileSync(
  "docs/proof/hosted-mandate.json",
  JSON.stringify(
    {
      chainId: 9800,
      address,
      agent: identity.agent.hex,
      owner: account.address,
      payees,
      cash,
      unit: String(unit),
      settlement: dep.settlement,
      oracle: dep.oracle,
      creation,
      configuration,
      wrap,
      funding: read(".diana/live-funding.json").funding,
    },
    null,
    2,
  ) + "\n",
);
console.log("Configured and funded", address);
