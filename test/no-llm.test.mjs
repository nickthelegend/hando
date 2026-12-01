import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { negotiate } from "../agent/negotiate.mjs";
test("model-free buyer obtains six signed offers and selects the cheapest without an API request", async () => {
  const providerTraffic = [];
  const data = { id: randomUUID(), events: [] };
  const result = await negotiate(
    { data, add: (e) => data.events.push(e), save() {} },
    undefined,
    undefined,
    { market: "premium", noLLM: true, observe: (kind) => providerTraffic.push(kind) },
  );
  assert.deepEqual(providerTraffic, []);
  assert.equal(data.events.length, 13);
  assert.equal(data.events.filter((e) => e.kind === "offer").length, 6);
  assert.equal(data.events.at(-1).actor, "Local buyer");
  assert.equal(
    result.price,
    Math.min(
      ...data.events.filter((e) => e.round === "Final").map((e) => e.price),
    ),
  );
  assert(data.events.every((e) => e.auth.signature && e.auth.digest));
});
