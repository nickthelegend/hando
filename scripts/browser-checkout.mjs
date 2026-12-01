// Starts one paid public checkout, or follows the operator's existing session after interruption.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import { execFileSync } from "node:child_process";
const { chromium } = createRequire(new URL("../vendor/fhish/packages/dashboard/package.json", import.meta.url))("playwright");
const market = process.argv[2];
assert(["premium", "standard"].includes(market), "Choose premium or standard.");
const site = "https://hando-qorechain.vercel.app";
const api = "https://hando-api.201-18-198-162.sslip.io";
const journal = ".diana/browser-" + market + ".json";
const proof = "docs/proof/hando-" + market + ".json";
if (fs.existsSync(proof)) throw Error("Public receipt already recorded for " + market);
fs.mkdirSync(".diana", { recursive: true, mode: 0o700 });
const state = fs.existsSync(journal) ? JSON.parse(fs.readFileSync(journal)) : {};
if (state.started && !state.id) throw Error("Reconcile the previous browser submission before retrying.");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext({ locale: "en-US", timezoneId: "UTC" });
  assert.equal((await context.cookies()).length, 0);
  const page = await context.newPage();
  const ledger = page.waitForResponse(r => r.url() === api + "/api/sessions" && r.request().method() === "GET");
  await page.goto(site + (state.id ? "/?run=" + state.id : "/"));
  assert.equal((await ledger).status(), 200);
  if (!state.id) {
    await page.locator("#runs option").first().waitFor({ state: "attached" });
    await page.locator("#market").selectOption(market);
    await page.locator("#engine").selectOption("haiku");
    const response = page.waitForResponse(r => r.request().method() === "POST" && r.url().startsWith(api + "/api/negotiate?"));
    state.started = new Date().toISOString();
    fs.writeFileSync(journal, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    await page.getByRole("button", { name: "Run a live negotiation" }).click();
    const reply = await response;
    const result = await reply.json();
    if (reply.status() !== 202) {
      if ([403, 409, 429, 503].includes(reply.status())) fs.unlinkSync(journal);
      throw Error("Checkout admission HTTP " + reply.status() + " · " + result.error);
    }
    assert.match(result.id, /^[a-f0-9-]{36}$/);
    state.id = result.id;
    fs.writeFileSync(journal, JSON.stringify(state));
    console.log(market, "admitted", state.id);
  }
  const runURL = site + "/?run=" + state.id;
  const deadline = Date.now() + 900000;
  let run;
  while (Date.now() < deadline) {
    const response = await fetch(api + "/api/sessions/" + state.id, { signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200);
    run = await response.json();
    if (run.receipt?.check?.tx || (run.done && !run.submission)) break;
    await wait(5000);
  }
  assert.equal(run.id, state.id);
  assert.equal(run.market, market);
  assert.equal(run.noLLM, false);
  if (run.submission && !run.receipt?.check?.tx)
    throw Error("Diana receipt pending for " + runURL + ". Run the same command to follow this order.");
  assert.equal(run.done, true);
  assert.equal(run.receipt?.check?.nothingMoved, market === "premium", run.error || run.status);
  // A recovered committee callback may arrive after the original UI polling stopped.
  await page.goto(runURL);
  await page.getByRole("heading", { name: market === "premium" ? "Nothing moved." : "Payment settled.", exact: true }).waitFor();
  assert.equal(await page.locator("#slip-link").getAttribute("href"), run.receipt.explorer.check);
  execFileSync(process.execPath, ["scripts/live-proof.mjs", run.id], { stdio: "inherit" });
  const selected = run.events.find(e => e.text === "place_order");
  const offer = run.events.find(e => e.actor === selected.seller && e.round === "Final");
  fs.writeFileSync(proof, JSON.stringify({
    name: "Hando · " + market + " ivory stock", site: runURL, api, browser: browser.version(),
    id: run.id, clickedAt: state.started, confirmedAt: new Date().toISOString(),
    seller: offer.actor, units: offer.price, status: run.status, verification: run.verification,
    window: run.window.hash, receipt: run.receipt,
  }, null, 2) + "\n", { flag: "wx" });
  console.log(run.status, run.receipt.explorer);
} finally {
  await browser.close();
}
