import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const checkout = JSON.parse(readFileSync("docs/proof/diana-checkout.json"));
const { chromium } = createRequire(
  new URL("../../fhish-qore/packages/dashboard/package.json", import.meta.url),
)("playwright");
const port = 4183;
const server = spawn(process.execPath, ["web/server.mjs"], {
  env: { ...process.env, BB_PORT: port },
  stdio: "inherit",
});
let browser;
try {
  for (let i = 0; i < 30; i++) {
    if (
      await fetch("http://127.0.0.1:" + port)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(200);
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [375, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 375 ? 812 : 1000 },
      deviceScaleFactor: 1,
    });
    await page.goto("http://127.0.0.1:" + port);
    await page.locator(".event").first().waitFor();
    const menu = page.getByRole("combobox");
    const incident = page.locator("#incident");
    await menu.selectOption("cf93303c-2ad8-4594-922d-4d2f7ef428b9");
    assert(await incident.isHidden());
    await menu.selectOption(checkout.session);
    await incident
      .getByRole("heading", { name: "Blocked: the agent cannot see its limit" })
      .waitFor();
    assert(
      (await incident.innerText()).includes(
        "batch " + checkout.encryptedResult.batchId,
      ),
    );
    assert.equal(await page.locator("#offers .offer").count(), 3);
    assert.equal(await page.locator(".how li").count(), 3);
    await page.locator(".hero-art").evaluate((img) => img.decode());
    await page.evaluate(() => document.fonts.ready);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth === innerWidth,
      ),
    );
    await page.getByText("Inspect evidence").click();
    assert(await page.getByText("Open signed session").isVisible());
    assert.equal(
      await page
        .getByRole("link", { name: "View settlement on Diana" })
        .getAttribute("href"),
      checkout.transactions.batch.explorer,
    );
    await page.getByText("Inspect evidence").click();
    await page.getByRole("button", { name: "Refresh" }).click();
    await page.waitForFunction(
      () => !document.querySelector("#refresh").disabled,
    );
    assert.equal(await menu.inputValue(), checkout.session);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      document.activeElement.blur();
    });
    await page.screenshot({
      path: "docs/shots/desk-" + width + ".jpg",
      type: "jpeg",
      quality: 86,
      fullPage: true,
    });
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
  if (server.exitCode === null && server.signalCode === null)
    await once(server, "exit");
}
