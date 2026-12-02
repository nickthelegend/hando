import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { verifyMessages } from "../scripts/verify.mjs";
import { ledger, negotiate } from "../agent/negotiate.mjs";
import { buildOwner, deskScript } from "./owner/build.mjs";
import { readRecordedReceipts, renderRecordedReceipts } from "./recorded-receipts.mjs";
const receipts = await readRecordedReceipts();
const port = Number(process.env.BB_PORT ?? 4178);
let active = null;
const ownerDir = "dist/local-owner";
let ownerBuild, deskBuild;
const files = new Map([
  ...["public-desk.json", "admissions.json"].map(file =>
    ["/proof/diana-matrix/" + file, ["docs/proof/diana-matrix/" + file, "application/json"]]),
  ...receipts.filter(r => r.entry).map(({entry}) => [
    "/proof/diana-matrix/" + entry.evidence, ["docs/proof/diana-matrix/" + entry.evidence, "text/plain"],
  ]),
  ["/og.jpg", ["web/assets/og.jpg", "image/jpeg"]],
  ...["native-validator.json", "diana-key-fingerprints.json", "verify-16-units.txt", "verify-48-units.txt"].map(file =>
    ["/proof/" + file, ["docs/proof/" + file, file.endsWith(".json") ? "application/json" : "text/plain"]]),
  ["/listing.mjs", ["web/listing.mjs", "text/javascript"]],
  ...["hero.webp", "seal.webp", "tag.webp", "wordmark.webp", "mark.webp"].map((n) => ["/" + n, ["web/assets/" + n, "image/webp"]]),
  ["/favicon.png", ["web/assets/favicon.png", "image/png"]],
  ["/apple-touch-icon.png", ["web/assets/apple-touch-icon.png", "image/png"]],
  ["/desk.css", ["web/desk.css", "text/css"]],

]);
const valid = /^[a-f0-9-]{36}\.json$/;
createServer(async (req, res) => {
  try {
    const p = new URL(req.url, "http://localhost").pathname;
    if (p === "/owner" || p === "/owner/" || p.startsWith("/owner/")) {
      if (p === "/owner/relay/input" && req.method === "POST") {
        if (req.headers.origin !== "http://" + req.headers.host ||
            req.headers["content-type"]?.split(";")[0] !== "application/json") return res.writeHead(403).end();
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 1024 * 1024) return res.writeHead(413).end();
          chunks.push(chunk);
        }
        const upstream = await fetch("https://fhish-api.201-18-198-162.sslip.io/input", {
          method: "POST", headers: { "content-type": "application/json" },
          body: Buffer.concat(chunks), signal: AbortSignal.timeout(30000),
        });
        return res.writeHead(upstream.status, { "content-type": "application/json" }).end(await upstream.text());
      }
      if (req.method !== "GET") return res.writeHead(405).end();
      res.setHeader("cross-origin-opener-policy", "same-origin");
      res.setHeader("cross-origin-embedder-policy", "require-corp");
      if (p === "/owner/public-key" || p === "/owner/crs") {
        const key = await fetch("https://fhish-api.201-18-198-162.sslip.io/keys/" + (p === "/owner/crs" ? "crs" : "public"), { signal: AbortSignal.timeout(15000) });
        if (!key.ok) return res.writeHead(503).end();
        return res.writeHead(200, { "content-type": "application/octet-stream" }).end(Buffer.from(await key.arrayBuffer()));
      }
      const name = p.slice("/owner/".length) || "index.html";
      const types = { html: "text/html", css: "text/css", js: "text/javascript", wasm: "application/wasm" };
      if (!/^(index\.html|owner\.css|wallet\.js|lib-[A-Z0-9]+\.js|tfhe_bg\.wasm)$/.test(name))
        return res.writeHead(404).end();
      await (ownerBuild ??= buildOwner(ownerDir).catch(error => { ownerBuild = null; throw error; }));
      const content = await readFile(ownerDir + "/" + name);
      return res.writeHead(200, { "content-type": types[name.split(".").pop()] }).end(content);
    }
    if (p === "/api/negotiate") {
      if (req.method !== "POST") {
        res.writeHead(405).end();
        return;
      }
      const origins = ["http://127.0.0.1:" + port, "http://localhost:" + port];
      if (
        !origins.includes(req.headers.origin) ||
        req.headers.origin !== "http://" + req.headers.host
      ) {
        res.writeHead(403).end();
        return;
      }
      if (active) {
        res.writeHead(409).end();
        return;
      }
      const log = ledger("Negotiation only");
      active = log.data.id;
      res
        .writeHead(202, { "content-type": "application/json" })
        .end(JSON.stringify({ id: active }));
      negotiate(log, undefined, undefined, {noLLM:new URL(req.url,"http://localhost").searchParams.get("mode")==="local",market:new URL(req.url,"http://localhost").searchParams.get("market") || "paper"})
        .then(async () => {
          log.data.status = "Verifying signatures";
          log.save();
          log.data.verification = await verifyMessages(log.data, "diana");
          log.data.status = "Quote selected";
          log.save();
        })
        .catch((e) => {
          log.data.status = "Setup required";
          log.data.error = e.message;
          log.save();
        })
        .finally(() => {
          active = null;
        });
      return;
    }
    let data, type;
    if (p === "/") {
      data = renderRecordedReceipts(await readFile("web/index.html", "utf8"), receipts);
      type = "text/html";
    } else if (p === "/desk.js") {
      data = await (deskBuild ??= deskScript().catch(error => { deskBuild = null; throw error; }));
      type = "text/javascript";
    } else if (p === "/api/sessions") {
      const all = await readdir("docs/runs").catch((e) => {
        if (e.code === "ENOENT") return [];
        throw e;
      });
      const runs = await Promise.all(
        all
          .filter((n) => valid.test(n))
          .map(async (n) => JSON.parse(await readFile("docs/runs/" + n))),
      );
      for (const r of runs) for (const e of r.events) delete e.auth;
      data = JSON.stringify(
        runs.sort((a, b) => b.started.localeCompare(a.started)),
      );
      type = "application/json";
    } else if (p.startsWith("/runs/") && valid.test(p.slice(6))) {
      data = await readFile("docs" + p);
      type = "application/json";
    } else if (files.has(p)) {
      const [file, mime] = files.get(p);
      data = await readFile(file);
      type = mime;
    } else {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        "content-type": type,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      })
      .end(data);
  } catch (e) {
    res.writeHead(e.code === "ENOENT" ? 404 : 500).end();
  }
}).listen(port, "127.0.0.1");
