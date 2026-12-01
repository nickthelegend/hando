import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(
  new URL("../vendor/fhish/packages/dashboard/package.json", import.meta.url),
)("playwright");
const proof = JSON.parse(fs.readFileSync("docs/proof/live-rejection.json"));
const home = "https://blind-buyer-qorechain.vercel.app/";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 375 ? 812 : 1000 },
      locale: "en-US",
      timezoneId: "UTC",
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(home + "?run=" + proof.id);
    await page.getByRole("heading", { name: "Nothing moved." }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".hero-art img").evaluate((e) => e.decode());
    assert.equal(await page.locator("#feed .event").count(), 13);
    assert.equal(await page.locator("#offers .offer").count(), 3);
    assert.equal(
      await page.locator("#slip-link").getAttribute("href"),
      proof.receipt.explorer.check,
    );
    assert.equal(
      await page.locator("#start").innerText(),
      "Run a live negotiation",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth === innerWidth,
      ),
    );
    await page.screenshot({
      path: "docs/shots/desk-" + width + ".jpg",
      fullPage: true,
      type: "jpeg",
      quality: 88,
    });
    await page.getByText("Inspect evidence", { exact: true }).click();
    assert.equal(
      await page
        .getByRole("link", { name: "View settlement on Diana" })
        .getAttribute("href"),
      proof.receipt.explorer.batch,
    );
    await page
      .locator("#runs")
      .selectOption("6b894462-852c-4c9d-8b62-6262aa76eef1");
    assert(await page.locator("#replay").isVisible());
    await page.locator("#refresh").click();
    await page.waitForFunction(
      () => !document.querySelector("#refresh").disabled,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      width + "px, verified production links, layout, archive and refresh",
    );
  }
} finally {
  await browser.close();
}
