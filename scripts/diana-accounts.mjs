// One-time provisioning of dedicated Blind Buyer testnet signers.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomInt } from "node:crypto";
import { generatePrivateKey } from "viem/accounts";
import { buildRegisterPqKeyMessage } from "@qorechain/qoresign";
import { fetchPqKeyStatus } from "@qorechain/qoresign/network";
import { ROOT, clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { accountKeys } from "@fhish/node/src/deploy.mjs";
import { field, message, signerFor, sendNative } from "./window.mjs";

process.umask(0o077);
const dir = path.resolve(".diana"),
  rest = "https://api-testnet.qore.host";
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const dep = loadDeployment("diana"),
  pub = clients("diana").pub;
assert.equal(await pub.getChainId(), 9800);
function createOnce(file, make) {
  if (!fs.existsSync(file))
    fs.writeFileSync(file, make(), { flag: "wx", mode: 0o600 });
}
const config = {},
  signers = {};
for (const role of ["owner", "agent"]) {
  const evmKeyFile = path.join(dir, role + ".evm"),
    pqSeedFile = path.join(dir, role + ".pq");
  createOnce(evmKeyFile, generatePrivateKey);
  createOnce(pqSeedFile, () => randomBytes(32).toString("hex"));
  signers[role] = signerFor(
    fs.readFileSync(evmKeyFile, "utf8").trim(),
    pqSeedFile,
  );
  config[role] = { evmKeyFile, pqSeedFile };
}
config.payees = [dep.roles.alice, dep.roles.bob, dep.roles.agent];
config.owner.policyFile = path.join(dir, "policy.json");
createOnce(config.owner.policyFile, () => {
  const mask = randomInt(1, 1 << config.payees.length);
  return JSON.stringify({
    ceiling: String(randomInt(30, 61)),
    members: config.payees.map((_, i) => Boolean(mask & (1 << i))),
  });
});
createOnce(path.join(dir, "config.json"), () => JSON.stringify(config));
const proofFile = "docs/proof/diana-accounts.json";
const journal = fs.existsSync(proofFile)
  ? JSON.parse(fs.readFileSync(proofFile))
  : {
      chainId: 9800,
      accounts: Object.fromEntries(
        Object.entries(signers).map(([r, s]) => [r, s.sender]),
      ),
      transactions: {},
    };
for (const role of Object.keys(signers))
  assert.equal(journal.accounts[role].hex, signers[role].sender.hex);
const save = () => {
  fs.writeFileSync(proofFile + ".tmp", JSON.stringify(journal, null, 2) + "\n");
  fs.renameSync(proofFile + ".tmp", proofFile);
};
const link = (r) => ({
  ...r,
  explorer: "https://explore.qore.network/tx/" + r.hash,
});
if (!journal.transactions.funding) {
  const deployer = signerFor(
    accountKeys("diana").deployer,
    path.join(ROOT, ".data/diana/keys/accounts/deployer.mldsa.seed"),
  );
  assert.equal(deployer.sender.hex.toLowerCase(), dep.deployer.toLowerCase());
  const amounts = { owner: 2000000, agent: 1000000 },
    sends = [];
  for (const [role, amount] of Object.entries(amounts)) {
    const recipient = signers[role].sender;
    assert.equal(
      await pub.getBalance({ address: recipient.hex }),
      0n,
      "Check prior funding before repeating a transfer",
    );
    const coin = message(field(1, "uqor"), field(2, String(amount)));
    sends.push({
      typeUrl: "/cosmos.bank.v1beta1.MsgSend",
      value: message(
        field(1, deployer.sender.bech32),
        field(2, recipient.bech32),
        field(3, coin),
      ),
    });
  }
  journal.transactions.funding = link({
    ...(await sendNative(deployer, sends)),
    from: deployer.sender.hex,
    amountsUqor: amounts,
  });
  save();
}
for (const [role, s] of Object.entries(signers)) {
  const status = () => fetchPqKeyStatus({ rest, address: s.sender.bech32 });
  if (!(await status()).registered) {
    const msg = buildRegisterPqKeyMessage({
      chainId: "qorechain-diana",
      account: s.sender.bech32,
      pqKey: s.pq,
      classicalPublicKey: s.classical.publicKey,
    });
    journal.transactions[role + "Registration"] = link(
      await sendNative(s, [msg], "classicalOnly"),
    );
    save();
  }
  const state = await status();
  assert(
    state.possessionProven &&
      Buffer.from(state.publicKey).equals(s.pq.publicKey),
  );
  console.log(role, s.sender.hex, "registered");
}
