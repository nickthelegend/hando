// Reproduce the public ingress check using a published quote and no signing wallet.
import assert from "node:assert/strict";
import * as wasm from "node-tfhe";
import { createPublicClient, http, keccak256 } from "viem";
import { attestDianaInput, dianaProofKeys, proveDianaInput } from "./diana-input.mjs";
import mandate from "../docs/proof/hosted-mandate.json" with { type: "json" };
import deployment from "../vendor/fhish/deployments/diana.json" with { type: "json" };

const gateway = "https://fhish-api.201-18-198-162.sslip.io";
const pub = createPublicClient({transport: http("https://evm-testnet.qore.host")});
const chainId = await pub.getChainId();
assert.equal(chainId, 9800);
const context = {chainId, executor: deployment.executor, user: mandate.agent, app: mandate.address};
const keys = await dianaProofKeys(gateway + "/keys/public", gateway + "/keys/crs");
const input = proveDianaInput(wasm, keys, context, 5, 16n);
const {scheme, ...untagged} = input;
const rejected = await fetch(gateway + "/input", {method: "POST", headers: {"content-type": "application/json"},
  body: JSON.stringify(untagged), signal: AbortSignal.timeout(30000)});
const {error} = await rejected.json();
assert.equal(rejected.status, 400);
assert.equal(error, "Expected input proof scheme " + scheme);
const attested = await attestDianaInput(pub, gateway, context.executor, input);
console.log(JSON.stringify({
  checkedAt: new Date().toISOString(), gateway, context, type: "uint64", publicTestValue: 16,
  scheme, provenListHash: keccak256(input.list), missingScheme: {http: rejected.status, error},
  accepted: {handle: attested.handle, ciphertextDigest: attested.ctDigest,
    attestationHash: keccak256(attested.proof), registeredSignatureVerified: true},
}, null, 2));
