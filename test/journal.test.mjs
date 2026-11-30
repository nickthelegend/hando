import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { checkoutJournal } from "../scripts/diana-session.mjs";

test("Diana recovery reuses submitted hashes and retries unfinished steps", async (t) => {
  const directory = fs.mkdtempSync(".bb-state-journal-");
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "checkpoint.json");
  const journal = checkoutJournal(file);
  await assert.rejects(
    journal.once("order", async () => {
      throw Error("unavailable");
    }),
  );
  assert.equal(
    await journal.once("order", async () => "confirmed hash"),
    "confirmed hash",
  );
  const resumed = checkoutJournal(file);
  assert.equal(
    await resumed.once("order", () => assert.fail("duplicate order")),
    "confirmed hash",
  );
});
