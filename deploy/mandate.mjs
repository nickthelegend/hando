// One-time operator setup. Only public deployment data leaves this machine.
import fs from "node:fs";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import * as wasm from "node-tfhe";
import { parseAbi } from "viem";
import { clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import {
  encryptWasm,
  fetchPublicKey,
  submitInput,
} from "@fhish/node/src/client.mjs";
import { openWindow } from "../scripts/window.mjs";
import { checkoutJournal, sendEvm } from "../scripts/diana-session.mjs";

const read = (f) => JSON.parse(fs.readFileSync(f));
const { owner, payees } = read(
  process.env.BB_DIANA_CONFIG || ".diana/config.json",
);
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
const netKey = await fetchPublicKey(relayer);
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
const policy = ".diana/host-policy.json";
if (!fs.existsSync(policy))
  fs.writeFileSync(
    policy,
    JSON.stringify({
      ceiling: randomInt(26, 41),
      members: [true, true, false],
    }),
    { flag: "wx", mode: 0o600 },
  );
const { ceiling, members } = read(policy);
async function seal(ty, value) {
  return submitInput(relayer, {
    ty,
    list: await encryptWasm(wasm, netKey, ty, value),
    user: account.address,
    app: address,
  });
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
