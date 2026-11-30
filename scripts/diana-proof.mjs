// Recheck both transaction indexes and the final encrypted movement on public Diana RPCs.
import fs from "node:fs";
import assert from "node:assert/strict";
import { parseAbi, parseEventLogs } from "viem";
import { abi, clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { verifyMessages } from "./verify.mjs";
import { listingIncident } from "../web/listing.mjs";
const file = "docs/proof/diana-checkout.json";
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const write = (p, obj) =>
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
const capture = process.argv.includes("--record");
const saved = capture ? null : read(file);
const journal = capture ? read(".diana/checkout.json") : null;
const accounts = read("docs/proof/diana-accounts.json");
const id = journal?.runId ?? saved.session;
const runFile = "docs/runs/" + id + ".json",
  run = read(runFile);
const { pub } = clients("diana"),
  dep = loadDeployment("diana");
const { deployment, receipt } = run,
  batch = receipt.batch;
assert.equal(await pub.getChainId(), 9800);
assert.equal(deployment.settlement.toLowerCase(), dep.settlement.toLowerCase());
const contractAbi = parseAbi([
  "function owner() view returns(address)",
  "function agent() view returns(address)",
  "function consumed() view returns(bool)",
  "event Processed(bytes32 indexed quote, bytes32 encryptedMovement)",
]);
const base = { address: deployment.address, abi: contractAbi };
for (const role of ["owner", "agent"])
  assert.equal(
    (await pub.readContract({ ...base, functionName: role })).toLowerCase(),
    accounts.accounts[role].hex.toLowerCase(),
  );
assert(await pub.readContract({ ...base, functionName: "consumed" }));
const sigs = await verifyMessages(run, "diana");
assert.equal(sigs.messages, 13);
assert(listingIncident(run)?.reply);
const transactions = {};
const hashes = capture
  ? {
      ...Object.fromEntries(
        Object.entries(accounts.transactions).map(([k, v]) => [k, v.hash]),
      ),
      creationWindow: journal.creationWindow.hash,
      deployment: deployment.tx,
      ownerWindow: journal.ownerWindow.hash,
      configuration: journal.configuration,
      wrap: journal.fundMandate,
      agentWindow: journal.agentWindow.hash,
      order: receipt.tx,
      batch: batch.tx,
    }
  : Object.fromEntries(
      Object.entries(saved.transactions).map(([k, v]) => [
        k,
        v.evmHash ?? v.nativeHash,
      ]),
    );
for (const [step, hash] of Object.entries(hashes)) {
  const evm = hash.startsWith("0x");
  const route = evm
    ? "?" +
      new URLSearchParams({
        query: "ethereum_tx.ethereumTxHash='" + hash + "'",
      })
    : "/" + hash;
  const res = await fetch(
    "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs" + route,
    { signal: AbortSignal.timeout(30000) },
  );
  assert(res.ok, step + " native lookup " + res.status);
  const result = await res.json(),
    native = evm ? result.tx_responses[0] : result.tx_response;
  assert(native && Number(native.code) === 0, step);
  const tx = {
    nativeHash: native.txhash,
    block: Number(native.height),
    explorer: "https://explore.qore.network/tx/" + native.txhash,
  };
  if (evm) {
    const r = await pub.getTransactionReceipt({ hash });
    assert.equal(r.status, "success");
    assert.equal(Number(r.blockNumber), tx.block);
    tx.evmHash = hash;
    if (step === "deployment")
      assert.equal(r.contractAddress.toLowerCase(), base.address.toLowerCase());
    if (step === "order") {
      const event = parseEventLogs({
        abi: contractAbi,
        logs: r.logs.filter(
          (l) => l.address.toLowerCase() === base.address.toLowerCase(),
        ),
        eventName: "Processed",
      })[0];
      assert.equal(event.args.encryptedMovement, receipt.movement);
      assert.equal(event.args.quote, receipt.quote);
    }
  } else assert.equal(tx.nativeHash, hash);
  transactions[step] = tx;
}
const settlement = { address: dep.settlement, abi: abi("FhishSettlement") };
const chainBatch = await pub.readContract({
  ...settlement,
  functionName: "batches",
  args: [BigInt(batch.batchId)],
});
assert.equal(chainBatch[3], batch.root);
assert.equal(Number(chainBatch[5]), batch.finalAt);
assert.equal(
  await pub.readContract({
    ...settlement,
    functionName: "verifyResult",
    args: [
      BigInt(batch.batchId),
      BigInt(batch.seq),
      receipt.movement,
      batch.postedDigest,
      batch.proof,
    ],
  }),
  true,
);
if (capture) {
  const windows = Object.fromEntries(
    ["creationWindow", "ownerWindow", "agentWindow"].map((k) => [
      k,
      journal[k].state,
    ]),
  );
  write(file, {
    network: "qorechain-diana",
    chainId: 9800,
    session: id,
    contract: deployment.address,
    token: deployment.cash,
    settlement: dep.settlement,
    windows,
    transactions,
    verification: sigs,
    encryptedResult: { movement: receipt.movement, ...batch, verified: true },
  });
  run.receipt.explorer = {
    order: transactions.order.explorer,
    batch: transactions.batch.explorer,
  };
  write(runFile, run);
} else assert.deepEqual(transactions, saved.transactions);
console.log(
  id,
  Object.keys(transactions).length +
    " confirmed transactions, " +
    sigs.messages +
    " verified messages, finalized batch " +
    batch.batchId,
);
