// Recover the inputs to Diana's on-chain FHE accumulator for a nested EVM call.
// Each candidate must match both accAt(sequence) and producedBy(result) before use.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createPublicClient, encodeAbiParameters, http, keccak256, parseAbi, parseAbiParameters, parseEventLogs, toHex, zeroHash } from "viem";
import { mandateAbi } from "../packages/sdk/src/checkout.mjs";
import { decodeFunctionData } from "viem";
import setup from "../docs/proof/native-spending-rule/setup.json" with { type: "json" };
import order from "../docs/proof/native-spending-rule/inside.json" with { type: "json" };
import dep from "../vendor/fhish/deployments/diana.json" with { type: "json" };
const pub = createPublicClient({ transport: http("https://evm-testnet.qore.host", { batch: true }) });
const ab = parseAbi([
  "function accAt(uint64) view returns(bytes32)", "function seq() view returns(uint64)",
  "function producedBy(bytes32) view returns(uint64)", "function confidentialTotalSupply() view returns(bytes32)",
  "function confidentialBalanceOf(address) view returns(bytes32)",
  "event FheOp(uint64 indexed seq,uint8 op,bytes32 a,bytes32 b,bytes32 c,bytes32 indexed result,address indexed caller,bytes32 acc)",
]);
const block = BigInt(order.tx_response.height), prior = block - 1n;
const read = (address, functionName, args, blockNumber = block) => pub.readContract({ address, abi: ab, functionName, args, blockNumber });
const executor = dep.executor;
const hash = (types, values) => keccak256(encodeAbiParameters(types, values));
const rTypes = parseAbiParameters("uint256,address,uint64,uint8,bytes32,bytes32,bytes32");
const aTypes = parseAbiParameters("bytes32,uint64,uint8,bytes32,bytes32,bytes32,bytes32");
const offer = decodeFunctionData({ abi: mandateAbi, data: "0x" + Buffer.from(order.tx.body.messages[0].data, "base64").toString("hex") }).args[0];
const config = await pub.getTransactionReceipt({ hash: setup.configuration });
const inputs = parseEventLogs({ abi: ab, eventName: "FheOp", logs: config.logs }).map(x => x.args.result);
const cash = dep.useCases.Native;
const known = new Set([...inputs, await read(cash,"confidentialTotalSupply",[],prior),
  await read(cash,"confidentialBalanceOf",[offer.payee],prior), await read(cash,"confidentialBalanceOf",[setup.mandate],prior)]);
known.delete(zeroHash);
const from = await read(executor,"seq",[],prior), end = await read(executor,"seq",[]);
assert(end > from && end - from <= 40n);
const logs = await pub.getLogs({address:executor,fromBlock:block,toBlock:block});
const ops = [];
let acc = await read(executor,"accAt",[from]);
const opNames = ["add","sub","le","select","max","eq","trivial"];
function* candidates() {
  for (const value of [0n,offer.price]) yield [6,toHex(value,{size:32}),toHex(5,{size:32}),zeroHash,5];
  const bools = [...known].filter(h=>h.endsWith("0001")), nums = [...known].filter(h=>h.endsWith("0501"));
  for (const a of nums) for (const b of nums) {
    for(const op of [0,1,2,5]) yield [op,a,b,zeroHash,[2,5].includes(op)?0:5];
    for(const cond of bools) yield [3,cond,a,b,5];
  }
}
for (let seq=from+1n;seq<=end;seq++) {
  const target = await read(executor,"accAt",[seq]);
  let found;
  for(const [op,a,b,c,t] of candidates()) {
    const r = hash(rTypes,[9800n,executor,seq,op,a,b,c]).slice(0,-4)+(t===5?"0501":"0001");
    if(hash(aTypes,[acc,seq,op,a,b,c,r])!==target) continue;
    assert.equal(await read(executor,"producedBy",[r]),seq);
    found={seq:Number(seq),op:opNames[op],a,b,c,result:r,acc:target,block:Number(block)};
    break;
  }
  assert(found,"Cannot reconstruct FHE operation "+seq);
  ops.push(found);known.add(found.result);acc=target;
}
const archive = {transaction:order.tx_response.txhash,block:Number(block),indexedLogs:logs.length,previousSeq:Number(from),
  previousAccumulator:await read(executor,"accAt",[from]),operations:ops};
if(process.argv.includes("--save")) fs.writeFileSync("docs/proof/native-spending-rule/operations.json",JSON.stringify(archive,null,2)+"\n");
console.log("Verified",ops.length,"consecutive accumulator transitions;",logs.length,"indexed logs at block",Number(block));
