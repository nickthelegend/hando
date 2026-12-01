// Exercise the same process permissions used by the bargaining worker, without reading any real secret.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { buyerProcessOptions } from "../../agent/isolated.mjs";
import { keypair, names, negotiate } from "../../agent/negotiate.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "hando-owner-"));
const ownerFile = path.join(dir, "policy.json");
try {
  writeFileSync(ownerFile, randomBytes(32), { mode: 0o600 });
  const modes = [];
  for (const noLLM of [false, true]) {
    const opts = buyerProcessOptions(noLLM);
    const code = `
      const fs=require("node:fs");
      const p=process.argv[1];
      let read;
      try { fs.readFileSync(p);read="allowed"; } catch(e){read=e.code;}
      const has=(perm,f)=>process.permission.has(perm,f);
      console.log(JSON.stringify({
        ownerRead:read, ownerWrite:has("fs.write",p), subprocess:has("child"),
        productionPolicyRead:has("fs.read",require("node:path").resolve(".diana/host-policy.json")),
        modelCredential:!!process.env.BB_ANTHROPIC_FILE && has("fs.read",process.env.BB_ANTHROPIC_FILE),
        envNames:Object.keys(process.env).sort()
      }));
    `;
    const child = spawnSync(process.execPath, [
      ...opts.execArgv,
      "--eval",
      code,
      ownerFile,
    ], { env: opts.env, encoding: "utf8" });
    assert.equal(child.status, 0, child.stderr);
    const result = JSON.parse(child.stdout);
    assert.equal(result.ownerRead, "ERR_ACCESS_DENIED");
    assert(
      !result.ownerWrite && !result.subprocess && !result.productionPolicyRead,
    );
    assert.equal(result.modelCredential, !noLLM);
    assert.deepEqual(
      result.envNames.filter((key) => key !== "__CF_USER_TEXT_ENCODING"),
      noLLM ? [] : ["BB_ANTHROPIC_FILE"],
    );
    modes.push({ mode: noLLM ? "local" : "haiku", ...result });
  }
  const data = { id: "permission-audit", events: [] };
  const traffic = [];
  const selected = await negotiate(
    {
      data,
      save() {},
      add: (e) => data.events.push(e),
    },
    keypair(),
    names.map(keypair),
    {
      market: "premium",
      noLLM: true,
      observe: (kind) => traffic.push(kind),
    },
  );
  assert.equal(data.events.length, 13);
  assert.equal(traffic.length, 0);
  assert.equal(names[selected.seller], data.events.at(-1).seller);
  console.log(
    JSON.stringify(
      {
        node: process.version,
        modes,
        signedLocalEvents: data.events.length,
        providerMessages: traffic.length,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
