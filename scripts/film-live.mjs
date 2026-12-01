// One authorized paid run. Capture only when updating the opening of the submission film.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(
  new URL("../vendor/fhish/packages/dashboard/package.json", import.meta.url),
)("playwright");
const site = "https://blind-buyer-qorechain.vercel.app/",
  api = "https://blind-buyer-api.201-18-198-162.sslip.io";
const dir = ".diana/judge-film";
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const size = { width: 1044, height: 696 };
  const ctx = await browser.newContext({
    viewport: size,
    locale: "en-US",
    timezoneId: "UTC",
    recordVideo: { dir, size },
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const beginning = performance.now();
  await page.goto(site);
  await page.locator("#slip-link").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const clicked = (performance.now() - beginning) / 1000;
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      r.url().startsWith(api + "/api/negotiate"),
  );
  await page.getByRole("button", { name: "Run a live negotiation" }).click();
  const reply = await response;
  assert.equal(reply.status(), 202, "A fresh order is required to film");
  const { id } = await reply.json();
  fs.writeFileSync(dir + "/session.txt", id);
  await page.waitForFunction(
    () =>
      document.querySelector("#slip-kind").textContent === "Live checkout" &&
      document.querySelector("#feed .event"),
  );
  await page.locator(".grid").scrollIntoViewIfNeeded();
  await wait(4000);
  const offers = (performance.now() - beginning) / 1000;
  await page.locator("#slip-title").scrollIntoViewIfNeeded();
  await page
    .getByRole("heading", { name: "Nothing moved." })
    .waitFor({ timeout: 900000 });
  await page.evaluate(() => scrollTo(0, 0));
  const confirmed = (performance.now() - beginning) / 1000;
  const run = await (await fetch(api + "/api/sessions/" + id)).json();
  assert.equal(run.receipt.check.nothingMoved, true);
  assert.equal(
    await page.locator("#slip-link").getAttribute("href"),
    run.receipt.explorer.check,
  );
  await wait(7800);
  const footage = page.video();
  const elapsed = (performance.now() - beginning) / 1000;
  await ctx.close();
  const file = await footage.path();
  const duration = Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ])
      .toString()
      .trim(),
  );
  const offset = duration - elapsed;
  const dest = "docs/film/edit/assets/";
  function cut(start, length, name) {
    execFileSync("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-ss",
      String(Math.max(0, start + offset)),
      "-i",
      file,
      "-t",
      String(length),
      "-an",
      "-vf",
      "fps=30",
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-preset",
      "fast",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      dest + name + ".mp4",
    ]);
  }
  // Cut between click, offers and final receipt; preserve the actual wording and timestamps.
  cut(clicked - 0.4, 3, "live-click");
  cut(offers - 1, 5, "live-offers");
  cut(confirmed + 0.4, 7, "live-rejection");
  fs.writeFileSync(
    dir + "/capture.json",
    JSON.stringify(
      {
        id,
        clicked,
        offers,
        confirmed,
        tx: run.receipt.check.tx,
        check: run.receipt.explorer.check,
      },
      null,
      2,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(id, run.status, run.receipt.explorer.check);
} finally {
  await browser.close();
}
