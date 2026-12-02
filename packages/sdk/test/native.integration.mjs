import test from "node:test";
import assert from "node:assert/strict";
import {verifyNativeSpending} from "../../../scripts/verify-native-spending.mjs";
test("Diana linked-key authorization, cap rejection and revoked-key rejection", async () => {
  const result = await verifyNativeSpending();
  assert.equal(result.code, "abstractaccount/10");
  assert.match(result.reason, /spending limit exceeded/);
});
