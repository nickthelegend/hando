// Link an order's executor operands to the gateway-attested inputs imported by configure.
import assert from "node:assert/strict";
import { decodeFunctionData, isAddressEqual, parseAbi, parseEventLogs } from "viem";

const abi = parseAbi([
  "function configure((bytes32 handle,bytes proof) limit,(address payee,bytes32 signingKeyHash,bytes32 member,bytes proof)[] candidates)",
  "event FheOp(uint64 indexed seq,uint8 op,bytes32 a,bytes32 b,bytes32 c,bytes32 indexed result,address indexed caller,bytes32 acc)",
]);
const op = { le: 2, select: 3, input: 7 };

export async function tracePolicyInputs(pub, mandate, executor, order) {
  const [tx, config] = await Promise.all([
    pub.getTransaction({hash: mandate.configuration}),
    pub.getTransactionReceipt({hash: mandate.configuration}),
  ]);
  assert.equal(config.status, "success");
  assert(isAddressEqual(tx.from, mandate.owner) && isAddressEqual(tx.to, mandate.address), "Unexpected configuration");
  assert(isAddressEqual(order.to, mandate.address) && config.blockNumber < order.blockNumber, "Unexpected order");
  const call = decodeFunctionData({abi, data: tx.input});
  assert.equal(call.functionName, "configure");
  const [limit, candidates] = call.args;
  function operations(receipt) {
    return parseEventLogs({abi, eventName: "FheOp", logs: receipt.logs.filter(log => isAddressEqual(log.address, executor))})
      .map(event => event.args).filter(event => isAddressEqual(event.caller, mandate.address));
  }
  const imports = operations(config).filter(event => event.op === op.input);
  assert.deepEqual(imports.map(event => event.c), [limit.handle, ...candidates.map(row => row.member)], "Configuration input handles differ");
  const ops = operations(order);
  const within = ops.find(event => event.op === op.le && event.b === imports[0].result);
  assert(within, "Order did not compare against the attested ceiling");
  const price = ops.find(event => event.op === op.select && event.a === within.result && event.b === within.a);
  assert(price, "Order did not select the checked price");
  const gate = ops.find(event => event.op === op.select && event.b === price.result && event.c === price.c);
  const index = imports.slice(1).findIndex(event => event.result === gate?.a);
  assert(index >= 0, "Order did not use an attested membership");
  const input = event => ({ external: event.c, handle: event.result, ciphertextDigest: event.a });
  return {configuration: tx.hash, configurationBlock: Number(config.blockNumber), payee: candidates[index].payee,
    ceiling: input(imports[0]), membership: input(imports[index + 1])};
}
