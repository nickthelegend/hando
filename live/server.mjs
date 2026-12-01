import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { ledger } from "../agent/negotiate.mjs";
import { stateDir } from "./identity.mjs";
import { budget, buyerReserve, relayReserve } from "./budget.mjs";
import { setup, submit, settle } from "./checkout.mjs";

// the public desk: Hando's new Vercel project, and the old Blind Buyer address while it redirects
const origins = ["https://hando-qorechain.vercel.app", "https://blind-buyer-qorechain.vercel.app"];
const dir = path.join(stateDir, "runs");
fs.mkdirSync(dir, { recursive: true });
const admissions = budget(stateDir);
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
function records() {
  return fs
    .readdirSync(dir)
    .filter((f) => uuid.test(f.slice(0, -5)) && f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f))))
    .sort((a, b) => b.started.localeCompare(a.started));
}
function summary(run) {
  return {
    ...run,
    events: run.events.map(({ auth, ...publicEvent }) => publicEvent),
  };
}
let active = null;
async function work(log, recover = false) {
  const run = log.data;
  try {
    const ctx = setup();
    if (!recover) await submit(log, ctx);
    await settle(log, ctx, admissions);
  } catch (error) {
    console.error(run.id, error.shortMessage || error.message.slice(0, 200));
    run.status = run.submission ? "Receipt pending" : "Run stopped";
    run.done = !run.submission;
    run.error = run.submission
      ? "Settlement could not be confirmed yet. The signed order can be checked on Diana."
      : /^Anthropic Messages API returned HTTP \d+$/.test(error.message)
        ? error.message
        : "Setup required · The operator must check the model, signer balance or Diana connection.";
    if (!run.spendingStarted) admissions.reconcile(run.id, 0n);
    log.save();
  } finally {
    active = null;
  }
}
async function recoverRuns() {
  for (const record of records()) {
    if (record.done && (!record.submission || record.receipt?.check?.tx)) continue;
    const log = ledger(record.mode, record.id, dir);
    if (record.submission) {
      log.data.done = false;
      delete log.data.error;
      active = record.id;
      await work(log, true);
    } else {
      if (!record.spendingStarted) admissions.reconcile(record.id, 0n);
      log.data.done = true;
      log.data.status = "Interrupted before checkout";
      log.save();
    }
  }
}
let recovering = false;
async function recover() {
  if (active || recovering) return;
  recovering = true;
  try {
    await recoverRuns();
  } catch (error) {
    console.error("Receipt recovery:", error.code || error.name);
  } finally {
    recovering = false;
  }
}
void recover();
setInterval(recover, 60000).unref();
export const api = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("vary", "Origin");
  if (origins.includes(req.headers.origin))
    res.setHeader("access-control-allow-origin", req.headers.origin);
  function send(status, body) {
    res
      .writeHead(status, { "content-type": "application/json" })
      .end(JSON.stringify(body));
  }
  try {
    if (req.method === "OPTIONS" && origins.includes(req.headers.origin)) {
      res.setHeader("access-control-allow-headers", "Content-Type");
      res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
      return send(204);
    }
    if (req.method === "GET") {
      if (url.pathname === "/health") {
        setup();
        return send(200, {
          network: "qorechain-diana",
          chainId: 9800,
          active,
          dailyCapQor: "1.4",
          runsPerVisitorPerHour: 2,
        });
      }
      if (url.pathname === "/api/sessions")
        return send(200, records().slice(0, 25).map(summary));
      const match = url.pathname.match(
        /^\/(api\/sessions|runs)\/([a-f\d-]+?)(\.json)?$/,
      );
      if (match && uuid.test(match[2])) {
        const record = JSON.parse(
          fs.readFileSync(path.join(dir, match[2] + ".json")),
        );
        return send(200, match[1] === "runs" ? record : summary(record));
      }
    }
    if (req.method !== "POST" || url.pathname !== "/api/negotiate")
      return send(404, { error: "Unknown endpoint" });
    if (!origins.includes(req.headers.origin))
      return send(403, {
        error: "Open the public purchasing desk to start a run.",
      });
    const market = url.searchParams.get("market") || "premium",
      mode = url.searchParams.get("mode") || "haiku";
    if (
      !["premium", "standard", "restricted"].includes(market) ||
      !["haiku", "local"].includes(mode)
    )
      return send(400, { error: "Unknown purchasing option." });
    if (active || recovering)
      return send(409, { error: "A checkout is already running.", id: active });
    const id = randomUUID();
    active = id;
    try {
      const { mandate, client, relay } = setup();
      if (
        (await client.pub.getBalance({ address: mandate.agent })) <
          buyerReserve ||
        (await client.pub.getBalance({
          address: relay.client.account.address,
        })) < relayReserve
      )
        return send(503, {
          error:
            "Setup required · The Diana agent has insufficient QOR for another checkout.",
        });
      admissions.reserve(
        id,
        req.headers["x-real-ip"] || req.socket.remoteAddress,
      );
      const log = ledger("Live Diana", id, dir);
      Object.assign(log.data, { market, noLLM: mode === "local", done: false });
      log.save();
      send(202, { id });
      void work(log);
    } finally {
      if (res.statusCode !== 202) active = null;
    }
  } catch (e) {
    if (!res.headersSent)
      send(
        e.status ||
          (e.code === "ENOENT" &&
          url.pathname !== "/health" &&
          req.method === "GET"
            ? 404
            : 503),
        {
          error:
            e.status === 429
              ? e.message
              : "Setup required · Check the hosted agent configuration or Diana RPC.",
        },
      );
  }
});
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  api.listen(Number(process.env.BB_PORT || 4180), "0.0.0.0");
