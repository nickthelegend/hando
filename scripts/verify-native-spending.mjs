// Public Diana queries only. A code-zero envelope can still contain a failed execution.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi } from "viem";
import { nativeExecutionOutcome, DIANA_REST } from "../packages/sdk/src/native.mjs";
const load = name => JSON.parse(readFileSync(new URL("../docs/proof/native-spending-rule/" + name + ".json", import.meta.url)));
const pub = createPublicClient({ transport: http("https://evm-testnet.qore.host") });
export async function verifyNativeSpending() {
  const setup = load("setup"), base = "/qorechain/abstractaccount/v1/accounts/" + setup.owner;
  async function get(path, height) {
    const res = await fetch(DIANA_REST + path, { headers: height ? {"x-cosmos-block-height": String(height)} : {},
      signal: AbortSignal.timeout(20_000) });
    assert(res.ok, "Diana REST HTTP " + res.status + " at " + path);
    return res.json();
  }
  async function tx(label) {
    const saved = load(label).tx_response;
    const raw = await get("/cosmos/tx/v1beta1/txs/" + saved.txhash);
    assert.equal(raw.tx_response.height, saved.height);
    assert.equal(raw.tx_response.data, saved.data);
    return raw;
  }
  assert.equal(await pub.getChainId(), 9800);
  assert.equal((await get("/qorechain/abstractaccount/v1/config")).config.enabled, true);
  const [link, inside, over, revoke, retry] = await Promise.all(["link","inside","over","revoke","after-revoke"].map(tx));
  assert.deepEqual(link.tx.body.messages.map(m=>m["@type"].split(".").at(-1)),["MsgUpdateSpendingRules","MsgRegisterAuthenticator"]);
  const rule = link.tx.body.messages[0].rules[0];
  assert.deepEqual(rule, load("rules").rules[0]);
  assert.equal(rule.daily_limit,"80"); assert.equal(rule.per_tx_limit,"20"); assert(rule.enabled);
  const auth = link.tx.body.messages[1];
  assert.equal(auth.owner,setup.owner);assert.deepEqual(auth.permissions,["evm"]);
  for (const raw of [inside,over,retry]) {
    const [msg] = raw.tx.body.messages;
    assert.equal(msg["@type"],"/qorechain.abstractaccount.v1.MsgExecuteEVM");
    assert.equal(msg.pubkey,auth.pubkey); assert.equal(msg.account,setup.owner);assert.equal(msg.to,setup.mandate);
  }
  assert(nativeExecutionOutcome(inside).success);
  assert.equal(BigInt(inside.tx.body.messages[0].value),16n*10n**12n);
  assert.equal(Number(over.tx_response.code),0);
  assert.throws(()=>nativeExecutionOutcome(over),/per-tx limit 20uqor exceeded \(attempted 47\)/);
  assert.equal(revoke.tx.body.messages[0].pubkey,auth.pubkey); assert.equal(Number(revoke.tx_response.code),0);
  assert.equal(retry.tx_response.codespace,"abstractaccount");assert.equal(Number(retry.tx_response.code),10);
  assert.match(retry.tx_response.raw_log,/unbound or revoked/);
  const revoked = await get(base+"/authenticators",revoke.tx_response.height);
  assert(revoked.authenticators.some(a=>a.revoked && a.pubkey_hex===Buffer.from(auth.pubkey,"base64").toString("hex")));
  const receipt=load("inside-order").result;
  const abi=parseAbi(["function nativeOrder(bytes32) view returns(bytes32,uint256)","function oracle() view returns(address)",
    "function requests(uint256) view returns(bytes32,address,bytes4,uint64,bool)",
    "event OrderChecked(uint256 indexed id,bytes32 indexed quote,bool nothingMoved)",
    "function receipts(uint256) view returns(bytes32,uint64,bytes32,uint64,uint64,uint256,uint64,bytes32)"]);
  const read=(address,functionName,args)=>pub.readContract({address,abi,functionName,args});
  const [movement,id]=await read(setup.mandate,"nativeOrder",[receipt.quote]);
  assert.equal(movement,receipt.encryptedMovement);
  const oracle=await read(setup.mandate,"oracle");
  const req=await read(oracle,"requests",[id]);
  assert.equal(req[0],receipt.zeroCheck);
  const settledAt=(await read(oracle,"receipts",[id]))[6];
  const events=settledAt===0n?[]:await pub.getLogs({address:setup.mandate,event:abi.find(entry=>entry.name==="OrderChecked"),
    args:{id,quote:receipt.quote},fromBlock:settledAt,toBlock:settledAt});
  assert.equal(Boolean(events.length),req[4]);
  return {registered:link.tx_response.txhash,inside:inside.tx_response.txhash,
    payment:events.length?(events[0].args.nothingMoved?"moved zero":"paid"):"committee receipt pending",
    overCap:over.tx_response.txhash,reason:over.tx_response.events.find(e=>e.type==="abstractaccount_execution_failed").attributes.find(a=>a.key==="reason").value,
    revoked:revoke.tx_response.txhash,afterRevocation:retry.tx_response.txhash,code:"abstractaccount/10"};
}
if (process.argv[1] && import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await verifyNativeSpending(),null,2));
