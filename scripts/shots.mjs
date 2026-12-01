// Signed-out production checks. All order and receipt reads are read-only.
import matrix from "../docs/proof/diana-matrix/index.json" with { type: "json" };
import { checkOwnerDownload } from "./check-owner-download.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../vendor/fhish/packages/dashboard/package.json", import.meta.url))("playwright");
const proof = name => JSON.parse(fs.readFileSync("docs/proof/" + name, "utf8"));
const rejected = proof("live-rejection.json");
const paid = proof("hando-standard.json");
const home = "https://hando-qorechain.vercel.app/";
const archive = "**/runs/" + paid.id + ".json";
const ledger = "**/api/sessions";
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function capture(page, name, width) {
  await page.evaluate(() => document.fonts.ready);
  await page.locator("img").evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), "Horizontal overflow");
  if (!process.argv.includes("--check-only")) await page.screenshot({path: "docs/shots/" + name + "-" + width + ".jpg", fullPage: name !== "replay", type: "jpeg", quality: 88});
}

async function checkMatrix(page) {
  const table = page.getByRole("table", {name: "Public Diana matrix"});
  await page.locator("#diana-matrix summary").click();
  const rows = table.locator("tbody tr");
  assert.equal(await rows.count(), matrix.length);
  for (const [i, entry] of matrix.entries()) {
    const run = JSON.parse(fs.readFileSync("docs/runs/" + entry.id + ".json", "utf8"));
    const {explorer, check} = run.receipt;
    const row = rows.nth(i);
    assert.equal(await row.locator("td").last().innerText(), check.nothingMoved ? "Moved zero" : "Paid");
    assert.deepEqual(await row.locator("td a").evaluateAll(links => links.map(a => a.href)),
      [explorer.order, explorer.batch, explorer.check]);
    assert.equal(await row.getByRole("link", {name:entry.scenario, exact:true}).getAttribute("href"), "?run=" + entry.id + "#desk");
    const proofPath = "/proof/diana-matrix/" + entry.evidence;
    const response = await page.request.get(home + proofPath.slice(1));
    assert.equal(response.status(), 200);
    assert((await response.body()).equals(fs.readFileSync("docs" + proofPath)), "Production verifier output differs");
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), "Expanded matrix overflows");
  await rows.first().locator("th a").click();
  await page.getByText("Your browser verified all 13 ML-DSA-87 message signatures from the archived file.").waitFor();
  assert.equal(await page.locator("#runs").inputValue(), matrix[0].id);
  assert.equal(await page.getByRole("link", {name:/Read the batch signature verification/}).getAttribute("href"),
    "/proof/diana-matrix/" + matrix[0].evidence);
}

async function checkedReplay(page) {
  await page.getByText("Replay of recorded run " + paid.id + ", 2026-12-01 UTC", {exact:true}).waitFor({timeout:5500});
  await page.getByText("Your browser verified all 13 ML-DSA-87 message signatures from the archived file.").waitFor({timeout: 5500});
  assert.match(await page.locator("#slip-kind").textContent(), /Recorded run, 2026-12-01 UTC/);
  assert.match(await page.locator("#slip-detail").textContent(), /Ochre Press · 16 units quoted. Batch 79/);
  assert.equal(await page.locator("#transcript-kind").textContent(), "Replay of recorded run " + paid.id + ", 2026-12-01 UTC");
  await page.waitForFunction(() => Math.abs(document.querySelector("#transcript").getBoundingClientRect().top) < 4);
  const rows = page.locator("#feed .event");
  assert.equal(await rows.count(), 13);
  for (const [i, row] of (await rows.allTextContents()).entries())
    assert(row.includes("Message " + (i + 1) + " · ML-DSA-87 verified"));
  for (const [name, key] of [["View order on Diana", "order"], ["View settlement on Diana", "batch"], ["View committee receipt", "check"]]) {
    const link = page.locator("#record").getByRole("link", {name});
    assert(await link.isVisible());
    assert.equal(await link.getAttribute("href"), paid.receipt.explorer[key]);
  }
}

try {
  const staticPage = await browser.newPage({javaScriptEnabled: false});
  await staticPage.goto(home, {waitUntil: "domcontentloaded"});
  assert.equal(await staticPage.locator("#record section").count(), 2);
  assert.equal(await staticPage.locator("#slip-link").getAttribute("href"), rejected.receipt.explorer.check);
  await staticPage.close();

  for (const width of [375, 1440]) {
    const page = await browser.newPage({viewport: {width, height: width === 375 ? 812 : 1000}, locale: "en-US", timezoneId: "UTC", reducedMotion: width === 375 ? "reduce" : "no-preference"});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    page.on("requestfailed", req => errors.push(req.url() + " " + req.failure()?.errorText));
    const start = Date.now();
    await page.goto(home, {waitUntil: "domcontentloaded"});
    await page.waitForFunction(() => document.querySelector("#feed .event"), undefined, {timeout: 5500});
    console.log(width + "px · signed-out homepage showed a real ledger in " + (Date.now() - start) + " ms");
    assert.equal(await page.locator("#start").innerText(), "Run a live negotiation");

    const receipts = page.locator("#record section");
    assert.equal(await receipts.count(), 2);
    for (const [i, proof] of [rejected, paid].entries()) {
      const section = receipts.nth(i);
      assert.equal(await section.locator(".eyebrow").textContent(), "Recorded run, 2026-12-01 UTC");
      assert.match(await section.locator(".status").innerText(), i === 0 ? /48 units quoted · Nothing moved/ : /16 units paid/);
      assert.deepEqual(await section.locator("a").evaluateAll(links => links.map(a => a.href)),
        ["order", "batch", "check"].map(key => proof.receipt.explorer[key]));
    }
    assert.equal(await page.locator("#feed .event").count(), 13);
    assert.equal(await page.locator("#offers .offer").count(), 3);
    assert.equal(await page.locator("#slip-link").getAttribute("href"), rejected.receipt.explorer.check);
    for (const key of ["og:image", "twitter:image"])
      assert.equal(await page.locator('meta[property="' + key + '"],meta[name="' + key + '"]').getAttribute("content"), home + "og.jpg");
    assert((await page.locator('section[aria-labelledby="trust-heading"] p').innerText()).startsWith("Input proofs are pairing-based (classical); one testnet operator could decrypt."));
    await capture(page, "desk", width);
    await checkMatrix(page);

    await page.getByRole("link", {name: "Replay a recorded run"}).click();
    await checkedReplay(page);
    await capture(page, "replay", width);
    await page.locator("#replay").click();
    assert.match(await page.locator("#position").innerText(), /Signed message 1 of 13/);
    await page.locator("#replay").click();
    await page.reload({waitUntil:"domcontentloaded"});
    await checkedReplay(page);
    await page.locator("#test-receipts summary").click();
    assert.equal(await page.locator("#test-receipts tbody tr").count(), 4);
    assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
    await page.locator("#runs").selectOption("6b894462-852c-4c9d-8b62-6262aa76eef1");
    await page.locator("#record a[href='/diana-checkout.json']").waitFor({state:"attached"});
    await page.locator("#refresh").click();
    await page.waitForFunction(() => !document.querySelector("#refresh").disabled);
    await page.getByRole("link", {name:"Seal my own limit"}).click();
    await page.getByText("Download the unsigned configure transaction", {exact:true}).click();
    await capture(page, "owner", width);
    if (width === 1440) await checkOwnerDownload(page);
    await page.getByRole("button", {name:"Connect QoreX"}).click();
    await page.getByText(/Setup required · Open Hando in QoreX/).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + "px · verified receipts, replay, archive refresh, no overflow or browser errors");
  }

  // Break one source at a time in this browser. Archived bytes never enter the live API.
  const page = await browser.newPage({reducedMotion:"reduce"});
  const exceptions = [];
  page.on("pageerror", e => exceptions.push(e.message));
  await page.route(ledger, () => {}); // Hold the list request until the desk's deadline.
  await page.goto(home, {waitUntil: "domcontentloaded"});
  await page.locator("#feed .event").first().waitFor();
  assert.equal(await page.locator("#record section").count(), 2);
  await page.locator("#runs").selectOption("");
  await page.getByRole("heading", {name:"Ledger unavailable."}).waitFor({timeout:5500});
  for (const id of ["feed", "offers", "record", "slip-detail"])
    assert.match(await page.locator("#" + id).innerText(), /timed out.*Refresh/);
  await page.getByRole("link", {name:"Replay a recorded run"}).click();
  await checkedReplay(page);
  await page.unroute(ledger);

  await page.route(archive, route => route.abort("failed"));
  await page.locator("#refresh").click();
  await page.getByText("Replay unavailable.", {exact:false}).first().waitFor();
  assert.equal(await page.locator("#feed .event").count(), 0);
  await page.unroute(archive);
  await page.getByRole("link", {name:"Retry ledger"}).click();
  await checkedReplay(page);

  await page.route(archive, async route => {
    const response = await route.fetch();
    const run = await response.json();
    run.events[7].text += "!";
    await route.fulfill({response, json:run});
  });
  await page.locator("#refresh").click();
  await page.getByText(/verification failed for message 8/).first().waitFor();
  assert.equal(await page.locator("#feed .event").count(), 0);
  assert.equal(await page.locator("#slip-link").innerText(), "Retry ledger");
  await page.unroute(archive);

  // A failed static archive must not block an unrelated live session.
  await page.route("**/runs/*.json", route => route.abort("failed"));
  await page.goto(home + "?recent=1", {waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => !document.querySelector("#refresh").disabled);
  await page.route(ledger, route => route.fulfill({json:[]}));
  await page.locator("#refresh").click();
  await page.getByRole("heading", {name:"No session yet."}).waitFor();
  assert.match(await page.locator("#feed").innerText(), /No signed conversation/);
  assert.match(await page.locator("#offers").innerText(), /No supplier quotes/);
  assert.match(await page.locator("#record").innerText(), /No order receipt/);
  await page.unroute(ledger);
  await page.locator("#refresh").click();
  await page.waitForFunction(() => document.querySelector("#runs").value && !document.querySelector("#refresh").disabled);
  assert.deepEqual(exceptions, []);
  await page.close();
  console.log("Verified timeout, empty list, unavailable archive, altered signature and retry against the production app");
} finally {
  await browser.close();
}
