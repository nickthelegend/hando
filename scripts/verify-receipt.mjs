// Read only. Resolve a hosted JudgeDesk order from either Diana transaction index.
import assert from "node:assert/strict";
import { createPublicClient, decodeFunctionData, http, isAddressEqual, keccak256, parseAbi, parseEventLogs } from "viem";
import { IQORE_PQC_ABI, PRECOMPILE_ADDRESSES } from "@qorechain/evm";
import { leaf, merkleProof, merkleRoot } from "@fhish/node/src/shared.mjs";
import { tracePolicyInputs } from "../live/policy-inputs.mjs";
import mandate from "../docs/proof/hosted-mandate.json" with { type: "json" };
import keys from "../docs/proof/diana-key-fingerprints.json" with { type: "json" };
import deployment from "../vendor/fhish/deployments/diana.json" with { type: "json" };

const evm = "https://evm-testnet.qore.host";
const rest = "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs";
const pub = createPublicClient({transport: http(evm, {batch: true, timeout: 12000, retryCount: 1})});
const abi = parseAbi([
  "struct Offer { address payee; uint64 price; uint64 expires; bytes32 terms; }",
  "function accept(Offer,bytes,bytes,bytes,bytes)",
  "function offerDigest(Offer) view returns(bytes32)",
  "event Processed(bytes32 indexed quote,bytes32 encryptedMovement)",
  "event CheckRequested(uint256 indexed id,bytes32 indexed quote,bytes32 zeroCheck)",
  "event OrderChecked(uint256 indexed id,bytes32 indexed quote,bool nothingMoved)",
  "function receipts(uint256) view returns(bytes32 handle,uint64 plaintext,bytes32 ctDigest,uint64 batchId,uint64 seq,uint256 signers,uint64 settledAt,bytes32 receiptHash)",
  "event DecryptionSettled(uint256 indexed id,bytes32 indexed handle,uint64 plaintext,bytes32 ctDigest,uint64 batchId,uint256 signers,bytes32 receiptHash)",
  "function fulfill(uint256,uint64,bytes32,uint64,bytes32[],uint8[],bytes[],bytes[])",
  "function decryptionDigest(uint256,bytes32,bytes32,uint64) view returns(bytes32)",
  "function verifyQuorum(bytes32,uint8[],bytes[],bytes[]) view returns(uint256)",
  "function producedBy(bytes32) view returns(uint64)",
  "event BatchPosted(uint256 indexed batchId,uint64 fromSeq,uint64 toSeq,bytes32 opsAcc,bytes32 resultsRoot,uint64 finalAt)",
  "function postBatch(uint64,bytes32[],bytes32[],bytes,bytes)",
  "function batchDigest(uint256,uint64,uint64,bytes32,bytes32) view returns(bytes32)",
  "function verifyResult(uint256,uint64,bytes32,bytes32,bytes32[]) view returns(bool)",
  "function coprocessorKeyHash() view returns(bytes32)",
  "function committee() view returns(address)",
  "function threshold() view returns(uint8)",
  "function size() view returns(uint256)",
  "function nodeKeyHash(uint256) view returns(bytes32)",
]);

const read = (address, functionName, args, blockNumber) =>
  pub.readContract({address, abi, functionName, args, blockNumber});

async function indexedTransaction(hash) {
  const isEvm = hash.startsWith("0x");
  const path = isEvm ? "?" + new URLSearchParams({query: "ethereum_tx.ethereumTxHash='" + hash + "'"}) : "/" + hash.toUpperCase();
  const response = await fetch(rest + path, {signal: AbortSignal.timeout(15000)});
  assert(response.ok, "Diana native transaction lookup returned HTTP " + response.status);
  const json = await response.json();
  const tx = isEvm ? json.tx_responses?.[0] : json.tx_response;
  assert(tx && Number(tx.code) === 0, "No successful transaction in the native index");
  const attributes = tx.events.filter(e => e.type === "ethereum_tx").flatMap(e => e.attributes);
  const hashes = new Set(attributes.filter(a => a.key === "ethereumTxHash").map(a => a.value.toLowerCase()));
  assert.equal(hashes.size, 1, "Expected one EVM transaction in the native transaction");
  const [evmHash] = hashes;
  assert.equal(isEvm ? evmHash : tx.txhash.toLowerCase(), hash.toLowerCase(), "Native/EVM index mismatch");
  return {evmHash, nativeHash: tx.txhash, height: BigInt(tx.height)};
}

function receiptEvent(receipt, eventName, address) {
  assert.equal(receipt.status, "success", "Reverted transaction");
  const logs = parseEventLogs({abi, eventName, logs: receipt.logs.filter(log => isAddressEqual(log.address, address))});
  assert.equal(logs.length, 1, "Expected one " + eventName + " from " + address);
  return logs[0].args;
}

async function callArgs(hash, address, name) {
  const tx = await pub.getTransaction({hash});
  assert(tx.to && isAddressEqual(tx.to, address), "Expected " + name + " on " + address);
  const call = decodeFunctionData({abi, data: tx.input});
  assert.equal(call.functionName, name, "Unexpected call to " + address);
  return call.args;
}

async function movementBatch(handle, seq, fromBlock, settledAt) {
  const address = mandate.settlement;
  // Paginate only the interval between this order and its oracle receipt.
  for (let start = fromBlock; start <= settledAt; start += 1000n) {
    const toBlock = start + 999n < settledAt ? start + 999n : settledAt;
    const logs = await pub.getLogs({address, event: abi.find(e => e.name === "BatchPosted"), fromBlock: start, toBlock});
    for (const log of logs) {
      const {batchId, fromSeq, toSeq, opsAcc, resultsRoot} = log.args;
      if (seq < fromSeq || seq > toSeq) continue;
      const [end, handles, digests, key, signature] = await callArgs(log.transactionHash, address, "postBatch");
      const index = Number(seq - fromSeq);
      assert(end === toSeq && handles.length === Number(toSeq - fromSeq + 1n) && handles[index] === handle,
        "Movement handle missing at its executor sequence");
      const leaves = handles.map((h, i) => leaf(fromSeq + BigInt(i), h, digests[i]));
      assert.equal(merkleRoot(leaves), resultsRoot, "Posted Merkle root mismatch");
      const proof = merkleProof(leaves, index);
      if (!await read(address, "verifyResult", [batchId, seq, handle, digests[index], proof], settledAt)) continue;
      const at = log.blockNumber;
      const [digest, registeredKey] = await Promise.all([
        read(address, "batchDigest", [batchId, fromSeq, toSeq, opsAcc, resultsRoot], at),
        read(deployment.executor, "coprocessorKeyHash", [], at),
      ]);
      assert(registeredKey === keys.coprocessorKeyHash && keccak256(key) === registeredKey, "Batch signing key mismatch");
      assert(await pub.readContract({
        address: PRECOMPILE_ADDRESSES.pqcVerify.toLowerCase(), abi: IQORE_PQC_ABI,
        functionName: "pqcVerify", args: [key, signature, digest], blockNumber: at,
      }), "ML-DSA-87 batch signature failed pqcVerify");
      return {batchId, hash: log.transactionHash, height: at, digest};
    }
  }
  throw Error("No final signed batch contains the order movement");
}

async function verify(input) {
  assert(/^(?:0x)?[a-f\d]{64}$/i.test(input || ""), "Usage: node scripts/verify-receipt.mjs <0x-EVM-hash or native explorer hash>");
  assert.equal(await pub.getChainId(), keys.chainId, "Expected Diana chain 9800");
  assert.equal(keys.evaluationKey.digest, deployment.keySetId, "Evaluation-key fingerprint differs from the pinned deployment");
  const order = await indexedTransaction(input);
  const [orderReceipt, [offer]] = await Promise.all([
    pub.getTransactionReceipt({hash: order.evmHash}), callArgs(order.evmHash, mandate.address, "accept"),
  ]);
  const policy = await tracePolicyInputs(pub, mandate, deployment.executor, orderReceipt);
  assert(isAddressEqual(policy.payee, offer.payee), "Selected payee differs from the attested membership used");
  assert.equal(orderReceipt.blockNumber, order.height, "Order height mismatch");
  assert(isAddressEqual(orderReceipt.from, mandate.agent), "Unexpected purchasing agent");
  const {quote, encryptedMovement} = receiptEvent(orderReceipt, "Processed", mandate.address);
  const {id, quote: requestedQuote, zeroCheck} = receiptEvent(orderReceipt, "CheckRequested", mandate.address);
  assert(quote === requestedQuote && quote === await read(mandate.address, "offerDigest", [offer], order.height), "Order quote mismatch");
  const [handle, value, ctDigest, checkBatch, checkSeq, bitmap, height, receiptHash] = await read(mandate.oracle, "receipts", [id]);
  assert(height >= order.height && handle === zeroCheck, "No settled committee receipt for this order");
  assert(value === 0n || value === 1n, "Invalid zero-movement bit");
  const logs = await pub.getLogs({
    address: mandate.oracle, event: abi.find(e => e.name === "DecryptionSettled"), args: {id, handle},
    fromBlock: height, toBlock: height,
  });
  assert.equal(logs.length, 1, "Missing committee transaction");
  const {transactionHash: checkHash, args} = logs[0];
  assert.deepEqual(args, {id, handle, plaintext: value, ctDigest, batchId: checkBatch, signers: bitmap, receiptHash}, "Oracle event mismatch");
  const [final, call, seq, committee, rosterSize, threshold, roster, batchCommittee] = await Promise.all([
    pub.getTransactionReceipt({hash: checkHash}), callArgs(checkHash, mandate.oracle, "fulfill"),
    read(deployment.executor, "producedBy", [encryptedMovement], order.height),
    read(mandate.oracle, "committee", [], height), read(keys.committee, "size", [], height),
    read(keys.committee, "threshold", [], height),
    Promise.all(keys.nodeKeyHashes.map((_, i) => read(keys.committee, "nodeKeyHash", [BigInt(i)], height))),
    read(mandate.settlement, "committee", [], height),
  ]);
  assert(isAddressEqual(committee, keys.committee) && isAddressEqual(batchCommittee, keys.committee), "Committee address mismatch");
  assert.deepEqual(roster, keys.nodeKeyHashes, "Committee key hashes changed");
  assert(rosterSize === BigInt(roster.length) && threshold === keys.threshold, "Committee threshold or size changed");
  assert.deepEqual(receiptEvent(final, "OrderChecked", mandate.address), {id, quote, nothingMoved: value === 1n}, "Desk callback mismatch");
  assert.deepEqual(call.slice(0, 4), [id, value, ctDigest, checkBatch], "Committee calldata mismatch");
  const [, , , , proof, nodes, publicKeys, signatures] = call;
  const digest = await read(mandate.oracle, "decryptionDigest", [id, handle, ctDigest, value], height);
  const [quorum, included, batch] = await Promise.all([
    read(keys.committee, "verifyQuorum", [digest, nodes, publicKeys, signatures], height),
    read(mandate.settlement, "verifyResult", [checkBatch, checkSeq, handle, ctDigest, proof], height),
    movementBatch(encryptedMovement, seq, order.height, height),
  ]);
  assert(included && quorum === bitmap, "Committee signature or zero-check inclusion failed");
  const [batchIndex, checkIndex] = await Promise.all([indexedTransaction(batch.hash), indexedTransaction(checkHash)]);
  assert(batchIndex.height === batch.height && checkIndex.height === height, "Settlement height mismatch");
  for (const [label, tx] of [["Order", order], ["Movement batch " + batch.batchId, batchIndex], ["Committee receipt " + id, checkIndex]]) {
    console.log(label + " · block " + tx.height + " · " + tx.evmHash + "\n  https://explore.qore.network/tx/" + tx.nativeHash);
  }
  console.log("Attested policy inputs consumed · configure " + policy.configuration + " · block " + policy.configurationBlock);
  console.log("Ceiling handle " + policy.ceiling.handle + " · membership handle " + policy.membership.handle);
  console.log("ML-DSA-87 batch signature verified by pqcVerify eth_call at block " + batch.height + " · digest " + batch.digest);
  console.log("Coprocessor signing key (Keccak-256) " + keys.coprocessorKeyHash);
  console.log("TFHE evaluation key (SHA3-256, deployment manifest) " + keys.evaluationKey.digest);
  roster.forEach((key, i) => console.log("Committee node " + i + " (Keccak-256) " + key));
  console.log("Verified committee nodes " + nodes.join(", ") + " · threshold " + threshold + " of " + rosterSize);
  console.log("PASS · " + (value === 1n ? "moved zero" : "paid") + " · quoted " + offer.price + " units · payee " + offer.payee);
}

try {
  await verify(process.argv[2]);
} catch (error) {
  console.error("FAIL · " + (error.shortMessage || error.message).split("\n")[0]);
  process.exitCode = 1;
}
