// Render the public outcomes into the HTML so the first visit needs no live ledger.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { verifyRecording } from "./replay.mjs";

export async function readRecordedReceipts() {
  return Promise.all(["live-rejection", "hando-standard"].map(async name => {
    const proof = JSON.parse(await readFile("docs/proof/" + name + ".json", "utf8"));
    const bytes = await readFile("docs/runs/" + proof.id + ".json");
    const run = verifyRecording(bytes, proof.id);
    assert.deepEqual(run.receipt, proof.receipt);
    assert.equal(run.done, true);
    const order = run.events.findLast(e => e.kind === "tool" && e.text === "place_order");
    const offer = run.events.find(e => e.kind === "offer" && e.round === "Final" && e.actor === order.seller);
    const { check, explorer } = proof.receipt;
    assert.equal(typeof check.nothingMoved, "boolean");
    for (const key of ["order", "batch", "check"])
      assert.match(explorer[key], /^https:\/\/explore\.qore\.network\/tx\/[0-9a-f]{64}$/i);
    return { id: run.id, batchId: check.batchId, date: run.started.slice(0, 10), seller: offer.actor, units: offer.price,
      nothingMoved: check.nothingMoved, explorer };
  }));
}

export function renderRecordedReceipts(html, receipts) {
  const markup = receipts.map(({date, seller, units, nothingMoved, explorer}) => {
    const outcome = nothingMoved ? units + " units quoted · Nothing moved." : units + " units paid.";
    const links = [["order", "Order"], ["batch", "Settlement"], ["check", "Committee receipt"]]
      .map(([key, label]) => '<a target="_blank" rel="noopener" href="' + explorer[key] + '">' + label + ' on Diana ↗</a>');
    return '<section aria-label="' + seller + ' receipt"><p class="eyebrow">Recorded run, ' + date +
      ' UTC</p><p class="status">' + outcome + '</p><p>' + seller + '</p>' + links.join(' · ') + '</section>';
  }).join("\n");
  const first = receipts[0];
  return html
    .replace("{{receipt-date}}", first.date)
    .replace("{{receipt-outcome}}", first.nothingMoved ? "Nothing moved." : "Payment settled.")
    .replace("{{receipt-detail}}", first.seller + " · " + first.units + " units quoted. Batch " + first.batchId + ".")
    .replace("{{receipt-check}}", first.explorer.check)
    .replace("<!-- recorded receipts -->", markup);
}
