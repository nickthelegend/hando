// Read-only. Recheck the signed selection, encrypted movement proof and committee callback.
import fs from "node:fs";
import assert from "node:assert/strict";
import { parseAbi, parseEventLogs, decodeFunctionData } from "viem";
import { clients } from "@fhish/node/src/lib.mjs";
import { verifyMessages } from "./verify.mjs";
import { names } from "../agent/negotiate.mjs";
const read = (f) => JSON.parse(fs.readFileSync(f));
const mandate = read("docs/proof/hosted-mandate.json");
const proof = read("docs/proof/live-rejection.json");
const { pub } = clients("diana");
assert.equal(await pub.getChainId(), 9800);
const r = proof.receipt,
  run = await (
    await fetch(
      "https://blind-buyer-api.201-18-198-162.sslip.io/runs/" +
        proof.id +
        ".json",
    )
  ).json();
assert.equal((await verifyMessages(run)).messages, 13);
const abi = parseAbi([
  "function accept((address payee,uint64 price,uint64 expires,bytes32 terms),bytes,bytes,bytes,bytes)",
  "event Processed(bytes32 indexed quote,bytes32 encryptedMovement)",
  "event CheckRequested(uint256 indexed id,bytes32 indexed quote,bytes32 zeroCheck)",
  "event OrderChecked(uint256 indexed id,bytes32 indexed quote,bool nothingMoved)",
  "event DecryptionSettled(uint256 indexed id,bytes32 indexed handle,uint64 plaintext,bytes32 ctDigest,uint64 batchId,uint256 signers,bytes32 receiptHash)",
  "function verifyResult(uint256,uint64,bytes32,bytes32,bytes32[]) view returns(bool)",
]);
const order = await pub.getTransaction({ hash: r.tx });
const buyer = run.events.find((e) => e.text === "place_order");
const selected = run.events.find(
  (e) => e.actor === buyer.seller && e.round === "Final",
);
const offer = decodeFunctionData({ abi, data: order.input }).args[0];
assert.equal(order.to.toLowerCase(), mandate.address.toLowerCase());
assert.equal(order.from.toLowerCase(), mandate.agent.toLowerCase());
assert.equal(offer.price, BigInt(selected.price));
assert.equal(
  offer.payee.toLowerCase(),
  mandate.payees[names.indexOf(buyer.seller)].toLowerCase(),
);
const orders = await pub.getTransactionReceipt({ hash: r.tx });
const final = await pub.getTransactionReceipt({ hash: r.check.tx });
assert.equal(orders.status, "success");
assert.equal(final.status, "success");
function args(receipt, eventName, address) {
  return parseEventLogs({
    abi,
    eventName,
    logs: receipt.logs.filter(
      (e) => e.address.toLowerCase() === address.toLowerCase(),
    ),
  })[0].args;
}
const processed = args(orders, "Processed", mandate.address);
assert.deepEqual(processed, { quote: r.quote, encryptedMovement: r.movement });
const check = args(orders, "CheckRequested", mandate.address);
assert.deepEqual(check, {
  id: BigInt(r.check.id),
  quote: r.quote,
  zeroCheck: r.check.handle,
});
const outcome = args(final, "OrderChecked", mandate.address);
assert.deepEqual(outcome, { id: check.id, quote: r.quote, nothingMoved: true });
const receipt = args(final, "DecryptionSettled", mandate.oracle);
assert.equal(receipt.handle, check.zeroCheck);
assert.equal(receipt.id, check.id);
assert.equal(receipt.plaintext, 1n);
assert.equal(receipt.receiptHash, r.check.receiptHash);
assert(receipt.signers.toString(2).split("1").length - 1 >= 2);
assert(
  await pub.readContract({
    address: mandate.settlement,
    abi,
    functionName: "verifyResult",
    args: [
      BigInt(r.batch.batchId),
      BigInt(r.batch.seq),
      r.movement,
      r.batch.postedDigest,
      r.batch.proof,
    ],
  }),
);
console.log(
  buyer.seller,
  selected.price +
    " units; 13 signed messages; encrypted movement verified; quorum confirmed nothing moved at block",
  Number(final.blockNumber),
);
