import test from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, hexToBytes, parseAbi, zeroHash } from "viem";
import { DIANA, dianaNativeBroadcast, signNativePurchase } from "../src/index.mjs";

test("the native lane refuses executor calls before signing or broadcasting", async () => {
  const mandate = "0x1111111111111111111111111111111111111111";
  const reserve = encodeFunctionData({
    abi: parseAbi(["function reserve((address payee,uint64 price,uint64 expires,bytes32 terms)) payable"]),
    functionName: "reserve",
    args: [{ payee: mandate, price: 1n, expires: 2n, terms: zeroHash }],
  });
  const add = encodeFunctionData({
    abi: parseAbi(["function add(bytes32,bytes32) returns (bytes32)"]),
    functionName: "add",
    args: [zeroHash, zeroHash],
  });
  for (const [to, data] of [[mandate, add], [DIANA.executor, reserve]]) {
    await assert.rejects(signNativePurchase({ mandate: to, data }), /plain QOR reserve/);
    const message = {
      typeUrl: "/qorechain.abstractaccount.v1.MsgExecuteEVM",
      value: { to, data: hexToBytes(data) },
    };
    await assert.rejects(dianaNativeBroadcast({})([message]), /plain QOR reserve/);
  }
});
