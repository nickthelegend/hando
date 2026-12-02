// Read-only checks of the SDK against public QoreChain Diana (no keys, no gas):
// 1. A fresh SDK session's 13 ML-DSA-87 messages pass Diana's pqcVerify precompile.
// 2. sealBudget() proves a public test ceiling (16) and allowlist for the hosted JudgeDesk with scheme
//    fhish-tfhe-zkv2-1; the Fhish gateway attests each input and the executor's signing key checks out on chain.
//    The desk is already configured, so the owner simulation must revert with "owner or configured".
// Run: scripts/heavy.sh node packages/sdk/scripts/live-check.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { createPublicClient, http, keccak256 } from "viem";
import { handoTools, demoMarket, runLocalBuyer, verifySessionOnChain, sealBudget, DIANA } from "../src/index.mjs";

const out = { checkedAt: new Date().toISOString(), chainId: 9800 };
const hando = handoTools({ market: demoMarket({ scenario: "standard" }) });
await runLocalBuyer(hando);
out.freshSession = { id: hando.session.id, ...(await verifySessionOnChain(hando.session)) };
const recorded = JSON.parse(fs.readFileSync(process.argv[2] || "docs/proof/sdk-sessions/" +
  JSON.parse(fs.readFileSync("docs/proof/sdk-devchain-haiku.json")).sessions[0].session + ".json"));
out.haikuSession = { id: recorded.id, ...(await verifySessionOnChain(recorded)) };
console.log("pqcVerify", out.freshSession.messages, "+", out.haikuSession.messages, "messages at block", out.haikuSession.block);

const hosted = JSON.parse(fs.readFileSync("docs/proof/hosted-mandate.json"));
const pub = createPublicClient({ transport: http(DIANA.rpcUrl) });
const keyHashes = await Promise.all(hosted.payees.map((payee) =>
  pub.readContract({ address: hosted.address, abi: [{ type: "function", name: "supplierKey", stateMutability: "view",
    inputs: [{ type: "address" }], outputs: [{ type: "bytes32" }] }], functionName: "supplierKey", args: [payee] })));
const suppliers = hosted.payees.map((payee, i) => ({ payee, keyHash: keyHashes[i] }));
const started = Date.now();
const tx = await sealBudget({ mandate: hosted.address, ceiling: 16, suppliers, allowedSuppliers: hosted.payees.slice(0, 2), pub, simulate: false });
out.sealBudget = { mandate: tx.to, owner: tx.from, scheme: tx.scheme, inputs: 1 + suppliers.length, publicTestCeiling: 16,
  calldataBytes: (tx.data.length - 2) / 2, calldataHash: keccak256(tx.data), seconds: Math.round((Date.now() - started) / 1000) };
await assert.rejects(pub.call({ account: tx.from, to: tx.to, data: tx.data }), /owner or configured/);
out.sealBudget.ownerSimulation = "reverted: owner or configured (the hosted desk is already configured)";
console.log("sealBudget", tx.scheme, out.sealBudget.inputs, "attested inputs,", out.sealBudget.calldataBytes, "bytes of configure calldata");
fs.writeFileSync((process.env.HANDO_SDK_PROOF_DIR || "docs/proof") + "/sdk-live.json", JSON.stringify(out, null, 2) + "\n");
console.log("PASS · sdk live Diana checks");
