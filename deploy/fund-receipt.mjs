// Reallocate part of the original Blind Buyer testnet float. No deployer top-up.
import fs from "node:fs";
import assert from "node:assert/strict";
import { clients } from "@fhish/node/src/lib.mjs";
import { signerFor, sendNative, message, field } from "../scripts/window.mjs";
import { checkoutJournal } from "../scripts/diana-session.mjs";
const id = JSON.parse(fs.readFileSync(".diana/receipt-public.json")).agent;
const config = JSON.parse(fs.readFileSync(".diana/config.json"));
const { pub } = clients("diana");
assert.equal(await pub.getChainId(), 9800);
const { once } = checkoutJournal(".diana/receipt-funding.json");
for (const [role, amount] of [
  ["agent", 650000],
  ["owner", 600000],
]) {
  const result = await once(role, async () => {
    const balance = await pub.getBalance({ address: id.hex });
    assert.equal(
      balance,
      role === "agent" ? 0n : 650000000000000000n,
      "Reconcile existing transfer",
    );
    const sender = signerFor(
      fs.readFileSync(config[role].evmKeyFile, "utf8").trim(),
      config[role].pqSeedFile,
    );
    const coin = message(field(1, "uqor"), field(2, String(amount)));
    const msg = message(
      field(1, sender.sender.bech32),
      field(2, id.bech32),
      field(3, coin),
    );
    return {
      ...(await sendNative(
        sender,
        [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: msg }],
        "hybrid",
        50000,
      )),
      amountUqor: amount,
      recipient: id.hex,
    };
  });
  console.log(role, result.hash);
}
