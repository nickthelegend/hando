// Stage only the browser and the verified Diana records for Vercel.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const output = resolve(process.argv[2] || "dist/hando-desk");
await mkdir(output + "/runs", { recursive: true });
async function stageCheckout(name) {
  const proofPath = "docs/proof/" + name;
  const proof = JSON.parse(await readFile(proofPath, "utf8"));
  assert.equal(proof.chainId, 9800);
  assert.match(proof.session, /^[a-f0-9-]{36}$/);
  const record = "runs/" + proof.session + ".json";
  const run = JSON.parse(await readFile("docs/" + record, "utf8"));
  assert.equal(run.id, proof.session);
  assert.equal(run.receipt.batch.tx, proof.encryptedResult.tx);
  assert.equal(run.receipt.batch.root, proof.encryptedResult.root);
  assert.equal(proof.encryptedResult.verified, true);
  await copyFile("docs/" + record, output + "/" + record);
  await copyFile(proofPath, output + "/" + name);
  return record;
}
const record = await stageCheckout("diana-checkout.json");
const namedRecord = await stageCheckout("hando-checkout.json");
// The published desk calls the Hando alias. The local desk keeps its relative API.
const legacyApi = "https://blind-buyer-api.201-18-198-162.sslip.io";
const handoApi = "https://hando-api.201-18-198-162.sslip.io";
const browser = (await readFile("web/desk.js", "utf8")).replaceAll(legacyApi, handoApi);
assert(browser.includes(handoApi), "Public desk must include the Hando API origin");
await writeFile(output + "/desk.js", browser);
for (const name of ["desk.css", "listing.mjs"])
  await copyFile("web/" + name, output + "/" + name);
for (const name of ["hero.webp", "seal.webp", "tag.webp", "wordmark.webp", "mark.webp", "favicon.png", "apple-touch-icon.png", "og.jpg"])
  await copyFile("web/assets/" + name, output + "/" + name);
const html = await readFile("web/index.html", "utf8");
assert(html.includes('data-record=""'));
await writeFile(output + "/index.html", html.replace('data-record=""', 'data-record="/' + record + '" data-hando="/' + namedRecord + '"'));
const { buildOwner } = await import("../web/owner/build.mjs");
await buildOwner(output + "/owner");
await copyFile("web/vercel.json", output + "/vercel.json");
console.log(output);
