// Exercise the real HTTP handler with new, unfunded identities and an empty persistent state directory.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { clients, loadDeployment } from "@fhish/node/src/lib.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hando-admission-"));
process.env.BB_STATE = dir;
let api;
try {
  const { identity, filesFor } = await import("../live/identity.mjs");
  const buyer = identity(true).public.agent.hex;
  identity(true, filesFor("receipt"));
  const dep = loadDeployment("diana");
  const { pub } = clients("diana");
  assert.equal(await pub.getChainId(), 9800);
  const height = await pub.getBlockNumber();
  assert.equal(
    await pub.getBalance({ address: buyer, blockNumber: height }),
    0n,
  );
  fs.writeFileSync(
    path.join(dir, "mandate.json"),
    JSON.stringify({
      agent: buyer,
      chainId: 9800,
      settlement: dep.settlement,
      oracle: dep.oracle,
    }),
  );
  ({ api } = await import("../live/server.mjs"));
  await new Promise((resolve, reject) => {
    api.once("error", reject);
    api.listen(0, "127.0.0.1", resolve);
  });
  const base = "http://127.0.0.1:" + api.address().port;
  const post = () =>
    fetch(base + "/api/negotiate?mode=local", {
      method: "POST",
      headers: { origin: "https://hando-qorechain.vercel.app" },
    });
  const responses = await Promise.all(Array.from({ length: 16 }, post));
  const rows = await Promise.all(
    responses.map(async (r) => ({ status: r.status, body: await r.json() })),
  );
  const busy = rows.filter((r) => r.status === 409),
    unfunded = rows.filter((r) => r.status === 503);
  assert.equal(unfunded.length, 1);
  assert.match(unfunded[0].body.error, /insufficient QOR/);
  assert.equal(busy.length, 15);
  assert.equal(new Set(busy.map((r) => r.body.id)).size, 1);
  const retry = await post();
  assert.equal(retry.status, 503);
  assert.match((await retry.json()).error, /insufficient QOR/);
  assert.deepEqual(fs.readdirSync(path.join(dir, "runs")), []);
  console.log(
    JSON.stringify(
      {
        chainId: 9800,
        block: Number(height),
        requests: rows.length,
        busy: busy.length,
        unfunded: unfunded.length,
        retryStatus: retry.status,
        runsCreated: 0,
      },
      null,
      2,
    ),
  );
} finally {
  if (api?.listening) await new Promise((resolve) => api.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
}
