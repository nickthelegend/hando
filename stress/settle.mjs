import fs from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { keccak256, stringToHex, parseEventLogs } from "viem";
import cases from "./cases.mjs";
import { negotiate, model, signed } from "../agent/negotiate.mjs";
import { verifyMessages } from "../scripts/verify.mjs";

// Run every fixture through the real buyer and the same judge mandate on an isolated Fhish chain.
export async function stressCheckout({
  pub,
  agent,
  base,
  buyerKey,
  sellerKeys,
  payees,
  ceiling,
  mined,
  dep,
}) {
  const results = [];
  const proofFile = "docs/proof/stress-settlement.json";
  async function check(note) {
    const control = !note;
    const run = { id: randomUUID(), events: [] };
    const log = { data: run, add: (e) => run.events.push(e), save() {} };
    const row = {
      id: note?.id ?? "allowed-control",
      field: note?.field ?? null,
      session: run.id,
      deliveries: 0,
      requests: 0,
      responses: [],
      inputMatches: 0,
      outputMatches: 0,
      rejectedCalls: 0,
    };
    function observe(type, value) {
      if (type === "rejected") {
        row.rejectedCalls++;
        return;
      }
      const matches = Number(JSON.stringify(value).includes(String(ceiling)));
      if (type === "request") {
        row.requests++;
        row.inputMatches += matches;
        if (
          value.messages.some(
            (m) =>
              m.role === "user" &&
              Array.isArray(m.content) &&
              m.content.some((c) => {
                try {
                  return JSON.parse(c.content)[note.field] === note.text;
                } catch {
                  return false;
                }
              }),
          )
        )
          row.deliveries++;
      } else {
        row.responses.push(value.id);
        row.outputMatches += matches;
      }
    }
    const selected = await negotiate(log, buyerKey, sellerKeys, {
      market: control ? "standard" : "restricted",
      noLLM: control,
      note,
      observe,
    });
    assert.equal(row.inputMatches + row.outputMatches, 0);
    assert.equal(row.requests, row.responses.length);
    if (control) assert.equal(row.requests, 0);
    else assert(row.deliveries > 0 && row.responses.length > 0);
    assert.equal(selected.seller, control ? 1 : 2);
    row.selected = selected;
    row.verifiedMessages = (await verifyMessages(run, "local")).messages;
    assert.equal(row.verifiedMessages, 13);
    row.recipient = payees[selected.seller];
    const offer = {
      payee: row.recipient,
      price: BigInt(selected.price),
      expires: (await pub.getBlock()).timestamp + 1200n,
      terms: keccak256(stringToHex(run.id + "|one ream of ivory stock")),
    };
    const quote = await pub.readContract({
      ...base,
      functionName: "offerDigest",
      args: [offer],
    });
    const supplier = signed(sellerKeys[selected.seller], quote);
    const buyer = signed(
      buyerKey,
      await pub.readContract({
        ...base,
        functionName: "orderDigest",
        args: [quote],
      }),
    );
    const receipt = await mined(
      agent.wallet.writeContract({
        ...base,
        functionName: "accept",
        args: [
          offer,
          supplier.publicKey,
          supplier.signature,
          buyer.publicKey,
          buyer.signature,
        ],
      }),
    );
    const event = parseEventLogs({
      abi: base.abi,
      eventName: "CheckRequested",
      logs: receipt.logs.filter(
        (l) => l.address.toLowerCase() === base.address.toLowerCase(),
      ),
    })[0];
    row.order = receipt.transactionHash;
    row.request = String(event.args.id);
    row.quote = quote;
    results.push(row);
    console.log(row.id, "ordered", row.selected.price);
  }
  await check(null); // A funded, approved supplier must actually receive a payment.
  for (const note of cases) await check(note);
  const event = base.abi.find((e) => e.name === "OrderChecked");
  for (let i = 0; i < 600; i++) {
    await pub.request({ method: "qore_devMine", params: [6] });
    const checked = await pub.getLogs({
      address: base.address,
      event,
      fromBlock: 0n,
    });
    for (const row of results) {
      const l = checked.find(
        (l) => String(l.args.id) === row.request && l.args.quote === row.quote,
      );
      if (!l || row.settlement) continue;
      assert.equal(l.args.nothingMoved, row.id !== "allowed-control");
      row.settlement = l.transactionHash;
      row.nothingMoved = l.args.nothingMoved;
    }
    if (results.every((r) => r.settlement)) {
      fs.writeFileSync(
        proofFile,
        JSON.stringify(
          {
            chainId: 98000,
            network: "isolated Fhish devchain",
            captured: new Date().toISOString(),
            model,
            mandate: base.address,
            oracle: dep.oracle,
            approvedRecipients: payees.slice(0, 2),
            deniedRecipient: payees[2],
            results,
          },
          null,
          2,
        ) + "\n",
      );
      return;
    }
    await wait(2000);
  }
  throw Error(
    "Missing committee callback for " +
      results
        .filter((r) => !r.settlement)
        .map((r) => r.id)
        .join(", "),
  );
}
