import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/hando-mcp.mjs", import.meta.url));

test("hando-mcp speaks MCP over stdio and runs a full negotiation", async (t) => {
  const env = { PATH: process.env.PATH, HANDO_SCENARIO: "premium" };
  const child = spawn(process.execPath, [bin], { env, stdio: ["pipe", "pipe", "pipe"] });
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  lines.on("line", (line) => {
    const msg = JSON.parse(line);
    pending.get(msg.id)?.(msg);
  });
  let next = 0;
  const rpc = (method, params) => new Promise((resolve) => {
    const id = ++next;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } });
  assert.equal(init.result.serverInfo.name, "hando");
  assert.equal(init.result.protocolVersion, "2025-06-18");
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const list = await rpc("tools/list", {});
  assert.deepEqual(list.result.tools.map((x) => x.name), ["request_quote", "request_discount", "place_order"]);
  assert.equal(list.result.tools[0].inputSchema.additionalProperties, false);
  const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).result;
  const sellers = list.result.tools[0].inputSchema.properties.seller.enum;
  for (const seller of sellers) assert.equal((await call("request_quote", { seller })).isError, false);
  const finals = [];
  for (const seller of sellers) finals.push(JSON.parse((await call("request_discount", { seller })).content[0].text));
  const denied = await call("reveal_budget", {});
  assert.equal(denied.isError, true);
  const best = finals.reduce((a, b) => (b.price < a.price ? b : a));
  const order = await call("place_order", { seller: best.seller });
  assert.equal(order.structuredContent.status, "not submitted");
  assert.equal((await rpc("no/such", {})).error.code, -32601);
});
