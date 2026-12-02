// Read only. Resolve a hosted JudgeDesk order from either Diana transaction index.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import { createPublicClient, decodeFunctionData, http, isAddressEqual, keccak256, parseAbi, parseEventLogs } from "viem";
import { IQORE_PQC_ABI, PRECOMPILE_ADDRESSES } from "@qorechain/evm";
import { leaf, merkleProof, merkleRoot } from "@fhish/node/src/shared.mjs";
import { tracePolicyInputs } from "../live/policy-inputs.mjs";
import hostedMandate from "../docs/proof/hosted-mandate.json" with { type: "json" };
import keys from "../docs/proof/diana-key-fingerprints.json" with { type: "json" };
import deployment from "../vendor/fhish/deployments/diana.json" with { type: "json" };

const evm = "https://evm-testnet.qore.host";
const rest = "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs";
const pub = createPublicClient({transport: http(evm, {batch: true, timeout: 12000, retryCount: 1})});
const abi = parseAbi([
  "struct Offer { address payee; uint64 price; uint64 expires; bytes32 terms; }",
  "function accept(Offer,bytes,bytes,bytes,bytes)",
  "function reserve(Offer) payable",
  "function reservedBacking(bytes32) view returns(uint256)",
  "function agent() view returns(address)",
  "function owner() view returns(address)",
  "function agentKeyHash() view returns(bytes32)",
  "function token() view returns(address)",
  "function confidentialTotalSupply() view returns(bytes32)",
  "function confidentialBalanceOf(address) view returns(bytes32)",
  "function supplierKey(address) view returns(bytes32)",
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

async function movementBatch(address, handle, seq, fromBlock, settledAt) {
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
      const signatureCheck = testSignature => pub.readContract({
        address: PRECOMPILE_ADDRESSES.pqcVerify.toLowerCase(), abi: IQORE_PQC_ABI,
        functionName: "pqcVerify", args: [key, testSignature, digest], blockNumber: at,
      });
      const changed = signature.slice(0,-2)+(parseInt(signature.slice(-2),16)^1).toString(16).padStart(2,"0");
      const [valid, altered] = await Promise.all([signatureCheck(signature),signatureCheck(changed)]);
      assert.equal(valid,true,"ML-DSA-87 batch signature failed pqcVerify");
      assert.equal(altered,false,"pqcVerify accepted a one-bit change");
      return {batchId, hash: log.transactionHash, height: at, digest};
    }
  }
  throw Error("No final signed batch contains the order movement");
}

async function verifyBuyerTranscript(run,mandate,height) {
    const {verifySessionOnChain} = await import("../packages/sdk/src/session.mjs");
    const verified = await verifySessionOnChain(run);
    assert.equal(verified.messages, 13);
    const chosen = run.events.find(e=>e.kind==="tool" && e.text==="place_order");
    const final = run.events.find(e=>e.actor===chosen.seller && e.round==="Final");
    const names = ["Folio Mill","Ochre Press","Margin Supply"];
    const eventKey = event => keccak256(event.auth.publicKey);
    const registered = await Promise.all([
      read(mandate.address,"agentKeyHash",[],height),
      ...mandate.payees.map(payee=>read(mandate.address,"supplierKey",[payee],height))
    ]);
    for(const event of run.events){
      if(event.kind==="tool"){
        assert.equal(eventKey(event),registered[0],"Unregistered buyer signature");
        const call=run.toolCalls.find(t=>t.id===event.toolId);
        assert(call && run.responseIds.includes(call.response),"Missing model tool turn");
        assert.equal(call.name,event.text);assert.deepEqual(call.input,{seller:event.seller});
      } else {
        const index=names.indexOf(event.actor);
        assert(index>=0 && eventKey(event)===registered[index+1],"Unregistered supplier signature");
      }
    }
    assert.equal(new Set(run.responseIds).size,run.responseIds.length);
    console.log(verified.messages+" signed buyer and supplier messages verified on Diana · block "+verified.block);
    return {chosen,final,names};
}

async function verify(input, mandate = hostedMandate, run) {
  assert(/^(?:0x)?[a-f\d]{64}$/i.test(input || ""), "Usage: node scripts/verify-receipt.mjs <0x-EVM-hash or native explorer hash>");
  assert.equal(await pub.getChainId(), keys.chainId, "Expected Diana chain 9800");
  assert.equal(keys.evaluationKey.digest, deployment.keySetId, "Evaluation-key fingerprint differs from the pinned deployment");
  assert(isAddressEqual(mandate.oracle, deployment.oracle) && isAddressEqual(mandate.settlement, deployment.settlement), "Wrong Fhish deployment");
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
  if (run) {
    const {chosen, final, names}=await verifyBuyerTranscript(run, mandate, order.height);
    assert.equal(final.price,Number(offer.price));
    assert(isAddressEqual(mandate.payees[names.indexOf(chosen.seller)],offer.payee));
    assert.equal(offer.terms,keccak256(new TextEncoder().encode(run.id+"|one ream of ivory stock")));
    assert(isAddressEqual(await read(mandate.address,"agent",[],order.height),mandate.agent));
    assert(isAddressEqual(await read(mandate.address,"owner",[],order.height),mandate.owner));
    if(mandate.native) {
      const {nativeExecutionOutcome}=await import("../packages/sdk/src/native.mjs");
      const authorization=run.result?.authorization ?? run.timeline.find(e=>e.authorization)?.authorization;
      const auth=await fetch(rest+"/"+authorization).then(r=>r.json());
      assert(nativeExecutionOutcome(auth).success);
      const [message]=auth.tx.body.messages;
      assert.equal(auth.tx_response.txhash,authorization);
      assert(isAddressEqual(message.to,mandate.address));
      const reservation=decodeFunctionData({abi,data:"0x"+Buffer.from(message.data,"base64").toString("hex")});
      assert.equal(reservation.functionName,"reserve");assert.deepEqual(reservation.args,[offer]);
      assert.equal(BigInt(message.value),BigInt(mandate.unit)*offer.price);
      assert.equal(await read(mandate.address,"reservedBacking",[quote],BigInt(auth.tx_response.height)),BigInt(message.value));
      assert.equal(await read(mandate.address,"reservedBacking",[quote],order.height),0n);
      console.log("Native reservation bound to signed quote · "+auth.tx_response.txhash);
    }
  }
  const [handle, value, ctDigest, checkBatch, checkSeq, bitmap, height, receiptHash] = await read(mandate.oracle, "receipts", [id]);
  if (height===0n && run) {
    console.log("PENDING · verified signed order; committee request "+id+" is awaiting its callback");
    process.exitCode=2;
    return;
  }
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
  if (run?.result?.committeeReceipt) {
    assert.equal(run.result.status,value===1n?"moved zero":"paid");
    assert.equal(run.result.committeeReceipt.toLowerCase(),checkHash.toLowerCase());
  }
  assert.deepEqual(call.slice(0, 4), [id, value, ctDigest, checkBatch], "Committee calldata mismatch");
  const [, , , , proof, nodes, publicKeys, signatures] = call;
  const digest = await read(mandate.oracle, "decryptionDigest", [id, handle, ctDigest, value], height);
  const [quorum, included, batch] = await Promise.all([
    read(keys.committee, "verifyQuorum", [digest, nodes, publicKeys, signatures], height),
    read(mandate.settlement, "verifyResult", [checkBatch, checkSeq, handle, ctDigest, proof], height),
    movementBatch(mandate.settlement, encryptedMovement, seq, order.height, height),
  ]);
  assert(included && quorum === bitmap, "Committee signature or zero-check inclusion failed");
  const [batchIndex, checkIndex] = await Promise.all([indexedTransaction(batch.hash), indexedTransaction(checkHash)]);
  assert(batchIndex.height === batch.height && checkIndex.height === height, "Settlement height mismatch");
  for (const [label, tx] of [["Order", order], ["Movement batch " + batch.batchId, batchIndex], ["Committee receipt " + id, checkIndex]]) {
    console.log(label + " · block " + tx.height + " · " + tx.evmHash + "\n  https://explore.qore.network/tx/" + tx.nativeHash);
  }
  console.log("Attested policy inputs consumed · configure " + policy.configuration + " · block " + policy.configurationBlock);
  console.log("Ceiling handle " + policy.ceiling.handle + " · membership handle " + policy.membership.handle);
  console.log("pqcVerify returned true for the batch signature and false after one bit changed · block " + batch.height + " · digest " + batch.digest);
  console.log("Coprocessor signing key (Keccak-256) " + keys.coprocessorKeyHash);
  console.log("TFHE evaluation key (SHA3-256, deployment manifest) " + keys.evaluationKey.digest);
  roster.forEach((key, i) => console.log("Committee node " + i + " (Keccak-256) " + key));
  console.log("Verified committee nodes " + nodes.join(", ") + " · threshold " + threshold + " of " + rosterSize);
  console.log("PASS · " + (value === 1n ? "moved zero" : "paid") + " · quoted " + offer.price + " units · payee " + offer.payee);
}

try {
  if (process.argv[2] === "--run") {
    const run=JSON.parse(readFileSync(process.argv[3],"utf8"));
    assert.equal(run.chainId,9800);
    assert(isAddressEqual(run.mandate,run.deployment.address));
    const hash=run.result?.order ?? run.timeline.find(e=>e.order)?.order;
    if(hash) {
      await verify(hash,run.deployment,run);
    } else {
      const config=await pub.getTransactionReceipt({hash:run.deployment.configuration});
      assert.equal(config.status,"success");assert(isAddressEqual(config.to,run.mandate));
      assert(isAddressEqual(config.from,run.deployment.owner));
      const {chosen,final}=await verifyBuyerTranscript(run,run.deployment,config.blockNumber);
      const registration=await fetch(rest+"/"+run.deployment.registration).then(r=>r.json());
      assert.equal(Number(registration.tx_response.code),0);
      const [rule,link]=registration.tx.body.messages;
      const {evmToQor}=await import("@qorechain/sdk");
      const owner=evmToQor(run.deployment.owner);
      assert.equal(link["@type"],"/qorechain.abstractaccount.v1.MsgRegisterAuthenticator");
      assert.equal(link.owner,owner,"Unexpected link owner");assert.equal(link.account_address,owner,"Unexpected linked account");
      assert.equal("0x"+Buffer.from(link.pubkey,"base64").toString("hex"),run.deployment.agent.toLowerCase());
      assert.deepEqual(link.permissions,["evm"]);
      assert(rule.rules[0].allowed_evm_calls[0].startsWith(run.mandate.toLowerCase()+"/"));
      console.log("Owner configuration and linked-key rule confirmed · selected "+chosen.seller+" at "+final.price+" units");
      if(run.missingOperands){
        const at=BigInt(run.missingOperands.block);
        const token=await read(run.mandate,"token",[],at);
        assert(isAddressEqual(token,run.deployment.cash),"Unexpected payment token");
        const payee=run.deployment.payees[["Folio Mill","Ochre Press","Margin Supply"].indexOf(chosen.seller)];
        const expected=new Set([run.deployment.ceilingHandle,...await Promise.all([
          read(token,"confidentialTotalSupply",[],at),read(token,"confidentialBalanceOf",[payee],at),
          read(token,"confidentialBalanceOf",[run.mandate],at)])]);
        const {DIANA}=await import("../packages/sdk/src/owner.mjs");
        for(const handle of run.missingOperands.handles){
          assert(expected.has(handle),"Reported dependency is not a purchase operand");
          const result=await fetch(DIANA.gateway+"/handle/"+handle,{signal:AbortSignal.timeout(12_000)});
          const seq=await read(deployment.executor,"producedBy",[handle],at);
          assert(seq>0n);console.log("Required FHE sequence "+seq+" · current gateway HTTP "+result.status);
        }
      }
      console.log((run.error ? "BLOCKED" : "PENDING")+" · "+(run.error || run.status)+" · no verified committee receipt");
      process.exitCode=2;
    }
  } else await verify(process.argv[2]);
} catch (error) {
  console.error("FAIL · " + (error.shortMessage || error.message).split("\n")[0]);
  process.exitCode = 1;
}
