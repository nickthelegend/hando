import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { keccak256, stringToHex, parseAbi, parseEventLogs } from "viem";
import { abi, clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { negotiate, signed } from "../agent/negotiate.mjs";
import { identity, role, stateDir } from "./identity.mjs";
import { tracePolicyInputs } from "./policy-inputs.mjs";
import { relayCheck, receiptSigner } from "./relay.mjs";
import { evmMax, nativeMax, maxGoods, relayReserve } from "./budget.mjs";
import { openWindow } from "../scripts/window.mjs";
import { sendEvm } from "../scripts/diana-session.mjs";
import { verifyMessages } from "../scripts/verify.mjs";

const deskAbi = parseAbi([
  "function agent() view returns(address)",
  "function agentKeyHash() view returns(bytes32)",
  "function offerDigest((address payee,uint64 price,uint64 expires,bytes32 terms)) view returns(bytes32)",
  "function orderDigest(bytes32 quote) view returns(bytes32)",
  "function accept((address payee,uint64 price,uint64 expires,bytes32 terms),bytes,bytes,bytes,bytes)",
  "event Processed(bytes32 indexed quote,bytes32 encryptedMovement)",
  "event CheckRequested(uint256 indexed id,bytes32 indexed quote,bytes32 zeroCheck)",
  "event OrderChecked(uint256 indexed id,bytes32 indexed quote,bool nothingMoved)",
]);
const oracleAbi = parseAbi([
  "event DecryptionSettled(uint256 indexed id,bytes32 indexed handle,uint64 plaintext,bytes32 ctDigest,uint64 batchId,uint256 signers,bytes32 receiptHash)",
]);
const settlementAbi = parseAbi([
  "function verifyResult(uint256,uint64,bytes32,bytes32,bytes32[]) view returns(bool)",
]);
const dep = loadDeployment("diana");
export function setup() {
  const mandate = JSON.parse(
    fs.readFileSync(path.join(stateDir, "mandate.json")),
  );
  const id = identity();
  assert.equal(mandate.chainId, 9800);
  assert.equal(mandate.agent.toLowerCase(), id.public.agent.hex.toLowerCase());
  assert.equal(mandate.settlement.toLowerCase(), dep.settlement.toLowerCase());
  assert.equal(mandate.oracle.toLowerCase(), dep.oracle.toLowerCase());
  return {
    mandate,
    id,
    relay: receiptSigner(),
    client: clients("diana", id.key),
  };
}
export async function nativeExplorer(hash) {
  const query = new URLSearchParams({
    query: "ethereum_tx.ethereumTxHash='" + hash + "'",
  });
  const res = await fetch(
    "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?" + query,
    { signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok) throw Error("Native transaction index unavailable");
  const tx = (await res.json()).tx_responses?.[0];
  assert(
    tx && Number(tx.code) === 0 && /^[0-9A-F]{64}$/i.test(tx.txhash),
    "Waiting for native transaction index",
  );
  return "https://explore.qore.network/tx/" + tx.txhash;
}
export async function submit(log, ctx) {
  const { mandate, id, client } = ctx,
    { pub, account } = client,
    run = log.data;
  const desk = { address: mandate.address, abi: deskAbi };
  assert.equal(await pub.getChainId(), 9800);
  assert.equal(
    (await pub.readContract({ ...desk, functionName: "agent" })).toLowerCase(),
    account.address.toLowerCase(),
  );
  assert.equal(
    await pub.readContract({ ...desk, functionName: "agentKeyHash" }),
    id.public.keyHash,
  );
  const selected = await negotiate(log, id.buyer, id.sellers, {
    noLLM: run.noLLM,
    market: run.market,
  });
  run.status = "Checking signed messages on Diana";
  log.save();
  const goods = BigInt(selected.price) * BigInt(mandate.unit);
  assert(goods <= maxGoods);
  run.verification = await verifyMessages(run, "diana");
  run.status = "Opening one scoped transaction";
  run.deployment = {
    network: "diana",
    chainId: 9800,
    address: mandate.address,
    settlement: dep.settlement,
    cash: mandate.cash,
  };
  run.spendingStarted = true;
  log.save();
  run.window = await openWindow(
    role,
    account.address,
    [mandate.address],
    1,
    120,
    nativeMax,
  );
  run.status = "Placing the signed order";
  log.save();
  const offer = {
    payee: mandate.payees[selected.seller],
    price: BigInt(selected.price),
    expires: (await pub.getBlock()).timestamp + 600n,
    terms: keccak256(stringToHex(run.id + "|one ream of ivory stock")),
  };
  const quote = await pub.readContract({
    ...desk,
    functionName: "offerDigest",
    args: [offer],
  });
  const seller = signed(id.sellers[selected.seller], quote);
  const order = signed(
    id.buyer,
    await pub.readContract({
      ...desk,
      functionName: "orderDigest",
      args: [quote],
    }),
  );
  run.submission = {
    quote,
    fromBlock: Number(await pub.getBlockNumber()),
    goodsWei: String(goods),
  };
  log.save();
  run.submission.tx = await sendEvm(
    client,
    {
      ...desk,
      functionName: "accept",
      args: [
        offer,
        seller.publicKey,
        seller.signature,
        order.publicKey,
        order.signature,
      ],
    },
    evmMax,
  );
  log.save();
}
const events = (r, abi, address, name) =>
  parseEventLogs({
    abi,
    eventName: name,
    logs: r.logs.filter(
      (l) => l.address.toLowerCase() === address.toLowerCase(),
    ),
    strict: true,
  });
export async function settle(log, { mandate, client, relay }, admissions) {
  const { pub } = client,
    run = log.data,
    { submission } = run;
  const desk = { address: mandate.address, abi: deskAbi };
  if (!submission.tx) {
    const posted = await pub.getLogs({
      address: desk.address,
      event: deskAbi.find((e) => e.name === "Processed"),
      args: { quote: submission.quote },
      fromBlock: BigInt(submission.fromBlock),
    });
    if (!posted.length)
      throw Error("Order submission interrupted. No confirmed order found.");
    submission.tx = posted[0].transactionHash;
  }
  const order = await pub.waitForTransactionReceipt({
    hash: submission.tx,
    timeout: 120000,
  });
  assert.equal(order.status, "success");
  const movement = events(order, deskAbi, desk.address, "Processed")[0]?.args;
  const check = events(order, deskAbi, desk.address, "CheckRequested")[0]?.args;
  assert.equal(movement?.quote, submission.quote);
  assert.equal(check?.quote, submission.quote);
  const policyInputs = await tracePolicyInputs(pub, mandate, dep.executor, order);
  run.receipt = {
    policyInputs,
    tx: submission.tx,
    block: Number(order.blockNumber),
    movement: movement.encryptedMovement,
    quote: submission.quote,
    check: { id: String(check.id), handle: check.zeroCheck },
    explorer: {},
  };
  run.status = "Order placed · waiting for the encrypted batch";
  log.save();
  const relayer = process.env.BB_RELAYER;
  async function get(route) {
    const r = await fetch(relayer + route, {
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw Error("Fhish has not indexed this result yet");
    return r.json();
  }
  for (let i = 0; i < 240; i++) {
    try {
      const r = run.receipt;
      if (!r.explorer.order) {
        r.explorer.order = await nativeExplorer(submission.tx);
        log.save();
      }
      if (!r.batch) {
        const info = await get("/handle/" + r.movement);
        if (
          info.batchId != null &&
          (await pub.readContract({
            address: dep.settlement,
            abi: settlementAbi,
            functionName: "verifyResult",
            args: [
              BigInt(info.batchId),
              BigInt(info.seq),
              r.movement,
              info.postedDigest,
              info.proof,
            ],
          }))
        ) {
          const batch = await get("/batch/" + info.batchId);
          const settled = await pub.readContract({
            address: dep.settlement,
            abi: abi("FhishSettlement"),
            functionName: "batches",
            args: [BigInt(info.batchId)],
          });
          assert.equal(settled[3], batch.root);
          r.explorer.batch = await nativeExplorer(batch.tx);
          r.batch = {
            ...info,
            root: batch.root,
            tx: batch.tx,
            block: batch.block,
            finalAt: Number(settled[5]),
          };
          run.status = "Batch finalized · waiting for committee confirmation";
          log.save();
        }
      }
      if (r.batch) {
        const checked = await pub.getLogs({
          address: desk.address,
          event: deskAbi.find((e) => e.name === "OrderChecked"),
          args: { id: check.id, quote: submission.quote },
          fromBlock: order.blockNumber,
        });
        if (!checked.length && !run.relay?.attempted)
          await relayCheck(
            log,
            dep,
            relay,
            await get("/handle/" + check.zeroCheck),
          );
        if (checked.length) {
          const tx = await pub.getTransactionReceipt({
            hash: checked[0].transactionHash,
          });
          const oracle = events(
            tx,
            oracleAbi,
            dep.oracle,
            "DecryptionSettled",
          ).find((e) => e.args.id === check.id)?.args;
          const nothingMoved = checked[0].args.nothingMoved;
          assert(
            tx.status === "success" &&
              oracle?.handle === check.zeroCheck &&
              oracle.plaintext === (nothingMoved ? 1n : 0n),
          );
          r.explorer.check = await nativeExplorer(tx.transactionHash);
          r.check = {
            ...r.check,
            nothingMoved,
            tx: tx.transactionHash,
            block: Number(tx.blockNumber),
            receiptHash: oracle.receiptHash,
            signers: String(oracle.signers),
            batchId: Number(oracle.batchId),
          };
          let relayFee = 0n;
          if (run.relay?.attempted) {
            relayFee = relayReserve;
            if (run.relay.tx) {
              const delivered = await pub.getTransactionReceipt({
                hash: run.relay.tx,
              });
              relayFee =
                BigInt(run.relay.window.feeUqor) * 10n ** 12n +
                delivered.gasUsed * delivered.effectiveGasPrice;
            }
          }
          admissions.reconcile(
            run.id,
            relayFee +
              BigInt(run.window.feeUqor) * 10n ** 12n +
              order.gasUsed * order.effectiveGasPrice +
              (nothingMoved ? 0n : BigInt(submission.goodsWei)),
          );
          run.status = nothingMoved
            ? "Rejected · nothing moved"
            : "Payment settled";
          run.done = true;
          delete run.error;
          log.save();
          return;
        }
      }
    } catch (err) {
      if (err.code === "ERR_ASSERTION") throw err;
      if (i === 239) throw err;
    }
    await wait(3000);
  }
  throw Error("Committee receipt pending. Refresh the run to recheck.");
}
