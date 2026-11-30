import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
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
    await page.evaluate(() => document.fonts.ready);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth === innerWidth,
      ),
    );
    await page.getByText("Inspect evidence").click();
    assert(await page.getByText("Open signed session").isVisible());
    await page.getByText("Inspect evidence").click();
    await page.getByRole("button", { name: "Refresh" }).click();
    await page.locator(".event").first().waitFor();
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
