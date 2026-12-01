// One transfer from the existing Fhish deployer. Run only on the operator machine.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { signerFor, message, field, sendNative } from "../scripts/window.mjs";
import { checkoutJournal } from "../scripts/diana-session.mjs";
const root = process.env.FHISH_OPERATOR_DIR;
assert(root, "Set FHISH_OPERATOR_DIR to the private Fhish operator checkout");
const id = JSON.parse(fs.readFileSync(".diana/vps-public.json"));
const config = JSON.parse(fs.readFileSync("docs/proof/diana-accounts.json"));
const previous = Object.values(config.transactions.funding.amountsUqor).reduce(
  (a, b) => a + b,
  0,
);
const amount = 1900000,
  maxFee = 50000;
assert(previous + amount + maxFee <= 5000000);
const journal = checkoutJournal(".diana/live-funding.json");
const { pub } = clients("diana");
assert.equal(await pub.getChainId(), 9800);
const result = await journal.once("funding", async () => {
  assert.equal(
    await pub.getBalance({ address: id.agent.hex }),
    0n,
    "Reconcile previous funding before retry",
  );
  const key = fs
    .readFileSync(path.join(root, ".env"), "utf8")
    .match(/^FHISH_DEPLOYER_KEY=(0x[0-9a-fA-F]{64})$/m)?.[1];
  assert(key, "Missing Fhish deployer credential");
  const signer = signerFor(
    key,
    path.join(root, ".data/diana/keys/accounts/deployer.mldsa.seed"),
  );
  assert.equal(
    signer.sender.hex.toLowerCase(),
    loadDeployment("diana").deployer.toLowerCase(),
  );
  const coin = message(field(1, "uqor"), field(2, String(amount)));
  const send = message(
    field(1, signer.sender.bech32),
    field(2, id.agent.bech32),
    field(3, coin),
  );
  return {
    ...(await sendNative(
      signer,
      [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send }],
      "hybrid",
      maxFee,
    )),
    amountUqor: amount,
    recipient: id.agent.hex,
  };
});
console.log(JSON.stringify(result));
