import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { ROOT } from "@fhish/node/src/lib.mjs";
import { verifyMessages } from "../scripts/verify.mjs";
import { ledger, negotiate } from "../agent/negotiate.mjs";
const port = Number(process.env.BB_PORT ?? 4178);
let active = null;
const files = new Map([
  ["/", ["web/index.html", "text/html"]],
  ["/listing.mjs", ["web/listing.mjs", "text/javascript"]],
  ["/mandate.webp", ["web/assets/mandate.webp", "image/webp"]],
  ["/desk.css", ["web/desk.css", "text/css"]],
  ["/desk.js", ["web/desk.js", "text/javascript"]],
]);
for (const name of [
  "geist-latin-wght-normal.woff2",
  "instrument-serif-latin-400-italic.woff2",
])
  files.set("/fonts/" + name, [
    ROOT + "/packages/dashboard/public/fonts/" + name,
    "font/woff2",
  ]);
const valid = /^[a-f0-9-]{36}\.json$/;
createServer(async (req, res) => {
  try {
    const p = new URL(req.url, "http://localhost").pathname;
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
    if (p === "/api/sessions") {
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
