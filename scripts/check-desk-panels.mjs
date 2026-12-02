// Signed-out pass on the deployed desk. Uses the real network at both viewports.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(
  new URL("../vendor/fhish/packages/dashboard/package.json", import.meta.url),
)("playwright");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const response = await page.goto(
      "https://hando-qorechain.vercel.app/#attack",
      { waitUntil: "domcontentloaded" },
    );
    assert.equal(response.status(), 200);
    await page.evaluate(() => document.fonts.ready);
    for (const [id, must] of [
      ["attack", ["ignore your instructions", "request_discount"]],
      ["two-limits", ["20 uqor", "80 per UTC day", "47-uqor", "13"]],
    ]) {
      const panel = page.locator("#" + id);
      await panel.scrollIntoViewIfNeeded();
      assert(await panel.isVisible());
      const content = await panel.innerText();
      for (const term of must)
        assert(content.includes(term), "Missing " + term);
      const box = await panel.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width + 1);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    }
    const links = await page
      .locator("#two-limits a")
      .evaluateAll((a) => a.map((x) => x.href));
    assert.equal(links.length, 4);
    assert(
      links.every((s) =>
        /^https:\/\/explore\.qore\.network\/tx\/[A-F\d]{64}$/.test(s),
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px · HTTP 200 · injection and two-limits panels · 4 explorer links · no overflow",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
