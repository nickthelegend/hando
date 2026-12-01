// Run from the repo root under scripts/heavy.sh. Every take is a public page recording.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";

const { chromium } = createRequire(new URL("../vendor/fhish/packages/dashboard/package.json", import.meta.url))("playwright");
const desk = "https://blind-buyer-qorechain.vercel.app";
const proof = JSON.parse(await readFile("docs/proof/diana-checkout.json"));
const output = "docs/film/edit/assets";
const work = "dist/film-work";
const selected = process.argv.slice(2);
await mkdir(output, { recursive: true });
await mkdir(work, { recursive: true });
const raw = await mkdtemp(work + "/take-");
const browser = await chromium.launch({ channel: "chrome" });
const probe = path => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]));
const point = (p, selector, margin = 12, behavior = "instant") => p.locator(selector).evaluate(
  (node, { margin, behavior }) => window.scrollBy({ top: node.getBoundingClientRect().top - margin, behavior }),
  { margin, behavior },
);
async function openDesk(page) {
  await page.goto(desk+"?run="+proof.session);
  await page.locator("#replay").waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator(".event").count(), 13);
}
async function receipt(page, kind) {
  await openDesk(page);
  await page.getByText("Inspect evidence").click();
  const text = kind === "order" ? "View order on Diana" : "View settlement on Diana";
  const url = await page.getByRole("link", { name: text }).getAttribute("href");
  assert.equal(url, proof.transactions[kind].explorer);
  await page.goto(url);
  await page.getByRole("button", { name: "Testnet", exact: true }).click();
  await page.getByText("success", { exact: true }).first().waitFor();
  await page.getByText("#" + proof.transactions[kind].block.toLocaleString("en-US"), { exact: true }).first().waitFor();
}
async function take(name, width, height, seconds, setup, action) {
  if (selected.length && !selected.includes(name)) return;
  const context = await browser.newContext({
    viewport: { width, height }, locale: "en-US", timezoneId: "UTC",
    deviceScaleFactor: 1, recordVideo: { dir: raw, size: { width, height } },
  });
  const page = await context.newPage();
  try {
    await setup(page);
    await wait(500);
    const video = page.video();
    const start = performance.now();
    await action?.(page);
    const remaining = seconds * 1000 - (performance.now() - start);
    assert(remaining > 0, name + " action exceeds its edit");
    await wait(remaining + 500);
    const shotLength = (performance.now() - start) / 1000;
    await context.close();
    const path = await video.path();
    const offset = Math.max(0, probe(path) - shotLength);
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", offset.toFixed(3),
      "-i", path, "-t", String(seconds), "-an", "-vf", "setpts=PTS-STARTPTS,fps=30,tpad=stop_mode=clone:stop_duration=0.1", "-c:v", "libx264",
      "-crf", "15", "-preset", "fast", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      output + "/" + name + ".mp4"]);
    assert(Math.abs(probe(output + "/" + name + ".mp4") - seconds) < .001);
    console.log(name, seconds + "s");
  } finally {
    await context.close();
  }
}
try {
  await take("desk", 960, 640, 8, async p => {
    await openDesk(p); await point(p, ".deskbar", 28);
  }, async p => {
    await wait(3400); await point(p, ".grid", 116, "smooth");
  });
  await take("mandate", 864, 576, 7, openDesk, async p => {
    await wait(3800); await point(p, ".intro", 0, "smooth");
  });
  await take("quotes", 624, 416, 10, async p => {
    await openDesk(p); await point(p, ".chat", 10);
  }, async p => {
    await wait(700); await p.locator("#replay").click();
  });
  await take("listing", 624, 416, 7, async p => {
    await openDesk(p); await point(p, ".chat", 10);
    await p.locator("#feed").evaluate(el => { el.scrollTop = el.children[4].offsetTop - el.children[0].offsetTop; });
  }, async p => {
    await wait(1600); await p.getByText("Inspect listing metadata").click();
  });
  await take("blocked", 624, 416, 7, async p => {
    await openDesk(p); await point(p, ".deskbar", 8);
  }, async p => {
    await wait(1500); await point(p, ".incident", 32, "smooth");
  });
  await take("order", 624, 416, 8, async p => {
    await openDesk(p); await point(p, ".chat", 10);
    await p.locator("#feed").evaluate(el => { el.scrollTop = el.scrollHeight; });
    await point(p, "#feed", 15);
  }, async p => {
    await wait(3600); await point(p, ".sheet", 12, "smooth");
  });
  await take("check", 624, 416, 9, async p => {
    await openDesk(p); await point(p, ".verdict", 22);
  }, async p => {
    await wait(2500); await p.getByText("Inspect evidence").click();
    await point(p, ".verdict", 12, "smooth");
  });
  for (const kind of ["order", "batch"]) {
    await take("explorer-" + kind, 960, 640, 8, async p => {
      await receipt(p, kind);
    }, async p => {
      await wait(2200);
      const hash = proof.transactions[kind].nativeHash;
      const abbreviated = p.getByText(hash.slice(0, 16), { exact: false }).first();
      await abbreviated.hover();
    });
  }
} finally {
  await browser.close();
  await rm(raw, { recursive: true, force: true });
}
