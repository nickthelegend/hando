// Stage only the browser and the two public Diana evidence files for Vercel.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const output = resolve("dist/desk");
const proofPath = "docs/proof/diana-checkout.json";
const proof = JSON.parse(await readFile(proofPath, "utf8"));
assert.equal(proof.chainId, 9800);
assert.match(proof.session, /^[a-f0-9-]{36}$/);
const record = "runs/" + proof.session + ".json";
const run = JSON.parse(await readFile("docs/" + record, "utf8"));
assert.equal(run.id, proof.session);
assert.equal(run.receipt.batch.tx, proof.encryptedResult.tx);
assert.equal(run.receipt.batch.root, proof.encryptedResult.root);
assert.equal(proof.encryptedResult.verified, true);
await mkdir(output + "/runs", { recursive: true });
await mkdir(output + "/fonts", { recursive: true });
for (const name of ["desk.js", "desk.css", "listing.mjs"])
  await copyFile("web/" + name, output + "/" + name);
await copyFile("web/assets/mandate.webp", output + "/mandate.webp");
await copyFile("docs/" + record, output + "/" + record);
await copyFile(proofPath, output + "/diana-checkout.json");
for (const name of ["geist-latin-wght-normal.woff2", "geist-OFL.txt",
  "instrument-serif-latin-400-italic.woff2", "instrument-serif-OFL.txt"])
  await copyFile("../fhish-qore/packages/dashboard/public/fonts/" + name, output + "/fonts/" + name);
const html = await readFile("web/index.html", "utf8");
assert(html.includes('data-record=""'));
await writeFile(output + "/index.html", html.replace('data-record=""', 'data-record="/' + record + '"'));
console.log(output);
