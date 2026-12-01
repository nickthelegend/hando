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
const standard = JSON.parse(await readFile("docs/proof/hando-standard.json", "utf8"));
const recording = "runs/" + standard.id + ".json";
const { verifyRecording } = await import("../web/replay.mjs");
const bytes = await readFile("docs/" + recording);
assert.deepEqual(verifyRecording(bytes).receipt, standard.receipt);
await copyFile("docs/" + recording, output + "/" + recording);
await mkdir(output + "/proof", { recursive: true });
for (const file of ["native-validator.json", "diana-key-fingerprints.json", "verify-16-units.txt", "verify-48-units.txt"])
  await copyFile("docs/proof/" + file, output + "/proof/" + file);
const { buildOwner, deskScript } = await import("../web/owner/build.mjs");
await writeFile(output + "/desk.js", await deskScript());
await copyFile("web/desk.css", output + "/desk.css");
for (const name of ["hero.webp", "seal.webp", "tag.webp", "wordmark.webp", "mark.webp", "favicon.png", "apple-touch-icon.png", "og.jpg"])
  await copyFile("web/assets/" + name, output + "/" + name);
const html = await readFile("web/index.html", "utf8");
assert(html.includes('data-record=""'));
await writeFile(output + "/index.html", html.replace('data-record=""', 'data-record="/' + record + '" data-hando="/' + namedRecord + '"'));
await buildOwner(output + "/owner");
await copyFile("web/vercel.json", output + "/vercel.json");
console.log(output);
