// Recheck both transaction indexes and the final encrypted movement on public Diana RPCs.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { keccak256, parseAbi, parseEventLogs } from "viem";
import { clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { verifyMessages } from "./verify.mjs";
import { listingIncident } from "../web/listing.mjs";
const hando = process.argv.includes("--hando");
const file = hando ? "docs/proof/hando-checkout.json" : "docs/proof/diana-checkout.json";
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const write = (p, obj) =>
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
const capture = process.argv.includes("--record");
const saved = capture ? null : read(file);
const operatorDir = path.dirname(path.resolve(process.env.BB_DIANA_CONFIG || ".diana/config.json"));
const journal = capture ? read(path.join(operatorDir, hando ? "hando-mandate" : "", "checkout.json")) : null;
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
  "function agentKeyHash() view returns(bytes32)",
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
assert.equal(
  keccak256(run.events.find((e) => e.kind === "tool").auth.publicKey),
  await pub.readContract({ ...base, functionName: "agentKeyHash" }),
);
const windows = capture
  ? Object.fromEntries(
      ["creationWindow", "ownerWindow", "agentWindow"].map((k) => [
        k,
        journal[k].state,
      ]),
    )
  : saved.windows;
const settlement = { address: dep.settlement, abi: parseAbi([
  "event BatchPosted(uint256 indexed batchId,uint64 fromSeq,uint64 toSeq,bytes32 opsAcc,bytes32 resultsRoot,uint64 finalAt)",
  "function batches(uint256) view returns(uint64,uint64,bytes32,bytes32,uint64,uint64,uint8)",
  "function verifyResult(uint256,uint64,bytes32,bytes32,bytes32[]) view returns(bool)",
]) };
const executorEvents = parseAbi([
  "event FheOp(uint64 indexed seq,uint8 op,bytes32 a,bytes32 b,bytes32 c,bytes32 indexed result,address indexed caller,bytes32 acc)",
]);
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
const configReceipt = await pub.getTransactionReceipt({
  hash: hashes.configuration,
});
const tokenReceipt = await pub.getTransactionReceipt({ hash: hashes.wrap });
const sequences = [configReceipt, tokenReceipt].flatMap((r) =>
  parseEventLogs({
    abi: executorEvents,
    eventName: "FheOp",
    logs: r.logs.filter(
      (l) => l.address.toLowerCase() === dep.executor.toLowerCase(),
    ),
  }).map((l) => l.args.seq),
);
const posted = await pub.getLogs({
  address: dep.settlement,
  event: settlement.abi.find((e) => e.name === "BatchPosted"),
  fromBlock: configReceipt.blockNumber,
  toBlock: BigInt(batch.finalAt),
});
for (const seq of sequences) {
  const entry = posted.find(
    (l) => l.args.fromSeq <= seq && l.args.toSeq >= seq,
  );
  assert(entry, "Missing batch for setup operation " + seq);
  if (entry.transactionHash !== batch.tx)
    hashes["fhishBatch" + entry.args.batchId] = entry.transactionHash;
}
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
    if (step === "batch") {
      const event = parseEventLogs({
        abi: settlement.abi,
        logs: r.logs.filter(
          (l) => l.address.toLowerCase() === settlement.address.toLowerCase(),
        ),
        eventName: "BatchPosted",
      }).find((l) => Number(l.args.batchId) === batch.batchId);
      assert.equal(event?.args.resultsRoot, batch.root);
    }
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
  } else {
    assert.equal(tx.nativeHash, hash);
    if (step in windows) {
      const msg = result.tx.body.messages[0];
      const state = windows[step];
      assert.equal(msg["@type"], "/qorechain.pqc.v1.MsgOpenEVMWindow");
      assert.equal(
        msg.sender,
        accounts.accounts[step === "agentWindow" ? "agent" : "owner"].bech32,
      );
      assert.equal(
        Number(msg.blocks),
        Number(state.expiry_height) - Number(state.opened_height),
      );
      assert.equal(Number(msg.max_txs), Number(state.max_txs));
      assert.equal(String(msg.max_value), String(state.max_value));
      const targets = (a) => (a ?? []).map((t) => t.toLowerCase()).sort();
      assert.deepEqual(
        targets(msg.allowed_targets),
        targets(state.allowed_targets),
      );
    }
  }
  transactions[step] = tx;
}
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
} else {
  assert.deepEqual(transactions, saved.transactions);
  assert.deepEqual(saved.encryptedResult, {
    movement: receipt.movement,
    ...batch,
    verified: true,
  });
}
console.log(
  id,
  Object.keys(transactions).length +
    " confirmed transactions, " +
    sigs.messages +
    " verified messages, finalized batch " +
    batch.batchId,
);
