import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { budget, reservation } from "../live/budget.mjs";

test("hourly visitor limit persists across restarts; independent visitors share the UTC cap", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "buyer-budget-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const now = Date.now();
  let admissions = budget(dir);
  admissions.reserve("one", "visitor-a", now);
  admissions.reserve("two", "visitor-a", now);
  admissions = budget(dir);
  assert.throws(
    () => admissions.reserve("three", "visitor-a", now),
    /Two runs/,
  );
  assert.throws(
    () => admissions.reserve("four", "visitor-b", now),
    /daily allowance/,
  );
  admissions.reconcile("one", 100n);
  admissions.reserve("five", "visitor-b", now);
  assert.throws(
    () => admissions.reconcile("five", reservation + 1n),
    /Invalid charge/,
  );
});
test("uncertain spend remains reserved across UTC midnight", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "buyer-midnight-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const a = budget(dir),
    time = Date.parse("2026-12-01T23:59:59Z");
  a.reserve("late", "a", time);
  a.reserve("later", "b", time);
  assert.throws(() => a.reserve("next", "c", time + 2000), /daily allowance/);
});
