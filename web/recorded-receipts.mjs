// Render the public outcomes into the HTML so the first visit needs no live ledger.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import matrix from "../docs/proof/diana-matrix/index.json" with { type: "json" };
import { verifyRecording } from "./replay.mjs";

export async function readRecordedReceipts() {
  const featured = new Map();
  for (const name of ["live-rejection", "hando-standard"]) {
    const proof = JSON.parse(await readFile("docs/proof/" + name + ".json", "utf8"));
    featured.set(proof.id, proof.receipt);
  }
  const entries = new Map(matrix.map(entry => [entry.id, entry]));
  assert.equal(entries.size, matrix.length, "Repeated matrix order");
  return Promise.all([...new Set([...featured.keys(), ...entries.keys()])].map(async id => {
    const bytes = await readFile("docs/runs/" + id + ".json");
    const run = verifyRecording(bytes, id);
    const entry = entries.get(id);
    if (featured.has(id)) assert.deepEqual(run.receipt, featured.get(id));
    assert.equal(run.deployment.chainId, 9800);
    assert.equal(run.done, true);
    const order = run.events.findLast(e => e.kind === "tool" && e.text === "place_order");
    const offer = run.events.find(e => e.kind === "offer" && e.round === "Final" && e.actor === order.seller);
    const { check, batch, explorer } = run.receipt;
    assert.equal(typeof check.nothingMoved, "boolean");
    for (const key of ["order", "batch", "check"])
      assert.match(explorer[key], /^https:\/\/explore\.qore\.network\/tx\/[0-9a-f]{64}$/i);
    if (entry) {
      const output = await readFile("docs/proof/diana-matrix/" + entry.evidence, "utf8");
      for (const [label, block, hash, link] of [
        ["Order", run.receipt.block, run.receipt.tx, explorer.order],
        ["Movement batch " + batch.batchId, batch.block, batch.tx, explorer.batch],
        ["Committee receipt " + check.id, check.block, check.tx, explorer.check],
      ]) assert(output.includes(label + " · block " + block + " · " + hash + "\n  " + link), label + " differs from verifier output");
      const result = check.nothingMoved ? "moved zero" : "paid";
      assert(output.includes("PASS · " + result + " · quoted " + offer.price + " units · payee "), "Verifier outcome differs from recording");
    }
    return { id, featured: featured.has(id), entry, batchId: batch.batchId, checkId: check.id,
      date: run.started.slice(0, 10), seller: offer.actor, units: offer.price, nothingMoved: check.nothingMoved, explorer };
  }));
}

function renderMatrix(receipts) {
  const rows = matrix.map(entry => {
    const r = receipts.find(run => run.id === entry.id);
    const link = (key, text) => '<a target="_blank" rel="noopener" href="' + r.explorer[key] + '">' + text + '</a>';
    return '<tr><th scope="row"><a href="?run=' + r.id + '#desk">' + entry.scenario + '</a>' +
      r.seller + ' · ' + r.units + ' units' + (entry.prior ? ' · prior control' : '') + '</th>' +
      '<td>' + link("order", r.explorer.order.split("/").pop().slice(0, 6)) + '</td>' +
      '<td>' + link("batch", '#' + r.batchId) + '</td><td>' + link("check", '#' + r.checkId) + '</td>' +
      '<td>' + (r.nothingMoved ? 'Moved zero' : 'Paid') + '</td></tr>';
  });
  return '<details id="diana-matrix"><summary>Public Diana matrix</summary>' +
    '<p>All ' + rows.length + ' orders in this matrix ran on public Diana (9800). The 28-order denied-supplier study ran on isolated chain 98000. The receipts report movement. The case labels describe the hosted policy.</p>' +
    '<table aria-label="Public Diana matrix"><thead><tr><th scope="col">Case</th><th scope="col">Order tx</th>' +
    '<th scope="col">Batch</th><th scope="col">Committee receipt</th><th scope="col">Result</th>' +
    '</tr></thead><tbody>' + rows.join("\n") + '</tbody></table>' +
    '<p><a href="/proof/diana-matrix/public-desk.json">First public desk order and attested policy inputs ↗</a></p>' +
    (matrix.some(entry => entry.prior) ? '<p>Prior controls ran on December 1 UTC. The December 2 daily cap declined fresh controls. <a href="/proof/diana-matrix/admissions.json">View admission record ↗</a></p>' : '') +
    '</details>';
}

export function renderRecordedReceipts(html, receipts) {
  const markup = receipts.filter(r => r.featured).map(({date, seller, units, nothingMoved, explorer}) => {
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
    .replace("<!-- recorded receipts -->", markup + renderMatrix(receipts));
}
