// Read-only Diana audit. Scan every possible demo ceiling so the report cannot reveal which one was chosen.
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createPublicClient,
  decodeFunctionData,
  encodeAbiParameters,
  http,
  keccak256,
  parseAbi,
  parseEventLogs,
  toHex,
} from "viem";
import { loadDeployment, NETWORKS } from "@fhish/node/src/lib.mjs";

const read = (name) => JSON.parse(fs.readFileSync(name, "utf8"));
const mandate = read("docs/proof/hosted-mandate.json");
const run = read("docs/proof/live-rejection.json");
const session = read("docs/runs/" + run.id + ".json");
const dep = loadDeployment("diana");
const pub = createPublicClient({
  transport: http(NETWORKS.diana.rpc, { batch: { batchSize: 8 } }),
});
assert.equal(await pub.getChainId(), 9800);
const first = Number(
  (await pub.getTransactionReceipt({ hash: mandate.creation })).blockNumber,
);
const last = run.receipt.check.block;
assert(first <= last && last - first < 3000);
const same = (a, b) => a?.toLowerCase() === b.toLowerCase();
const zero = toHex(0n, { size: 32 });
const ceilings = Array.from({ length: 15 }, (_, i) => i + 26);
const needles = [];
for (const size of [8, 32]) {
  for (const value of ceilings) {
    const bytes = Buffer.from(toHex(value, { size }).slice(2), "hex");
    needles.push(bytes, Buffer.from(bytes).reverse());
  }
}
const memberWords = Buffer.from(
  encodeAbiParameters([{ type: "bool[3]" }], [[true, true, false]]).slice(2),
  "hex",
);
function scan(hex) {
  const bytes = Buffer.from(hex.slice(2), "hex");
  return {
    possibleCeiling: needles.some((n) => bytes.includes(n)),
    membershipSequence: bytes.includes(memberWords) ||
      bytes.includes(Buffer.from([1, 1, 0])),
  };
}
for (const n of needles) assert(scan("0x" + n.toString("hex")).possibleCeiling);
assert(scan("0x" + memberWords.toString("hex")).membershipSequence);
assert(!scan("0xabcd").possibleCeiling);

function scalarHits(obj) {
  let possibleCeiling = false, membershipSequence = false;
  function visit(v) {
    if (Array.isArray(v)) {
      if (
        JSON.stringify(v, (_, n) => typeof n === "bigint" ? String(n) : n) ===
          "[true,true,false]"
      ) membershipSequence = true;
      for (const item of v) visit(item);
    } else if (v !== null && typeof v === "object") {
      for (const item of Object.values(v)) visit(item);
    } else if (
      typeof v === "string" || typeof v === "bigint" || typeof v === "number"
    ) {
      const text = String(v);
      if (/^0x(?:[0-9a-f]{2})+$/i.test(text)) {
        const hits = scan(text);
        possibleCeiling ||= hits.possibleCeiling;
        membershipSequence ||= hits.membershipSequence;
      } else {
        possibleCeiling ||= /(?:^|[^0-9])(?:2[6-9]|3[0-9]|40)(?:[^0-9]|$)/.test(
          text,
        );
        membershipSequence ||= /\[\s*true\s*,\s*true\s*,\s*false\s*\]/.test(
          text,
        );
      }
    }
  }
  visit(obj);
  return { possibleCeiling, membershipSequence };
}
assert(scalarHits({ a: "price 35", b: [true, true, false] }).possibleCeiling);
assert(scalarHits({ b: [true, true, false] }).membershipSequence);
const surfaces = {};
function inspect(name, fields, metadata) {
  const row = surfaces[name] ??= {
    records: 0,
    possibleCeiling: 0,
    membershipSequence: 0,
  };
  row.records++;
  const hits = metadata ? [scalarHits(metadata)] : fields.map(scan);
  for (const k of ["possibleCeiling", "membershipSequence"]) {
    if (hits.some((h) => h[k])) row[k]++;
  }
}
const abi = parseAbi([
  "function configure((bytes32 handle,bytes proof) limit,(address payee,bytes32 signingKeyHash,bytes32 member,bytes proof)[] candidates)",
  "function accept((address payee,uint64 price,uint64 expires,bytes32 terms) offer,bytes,bytes,bytes,bytes)",
  "event FheOp(uint64 indexed seq,uint8 op,bytes32 a,bytes32 b,bytes32 c,bytes32 indexed result,address indexed caller,bytes32 acc)",
  "event CheckRequested(uint256 indexed id,bytes32 indexed quote,bytes32 zeroCheck)",
  "function isAllowed(bytes32,address) view returns(bool)",
  "function publicDecryptable(bytes32) view returns(bool)",
]);
const blockNumber = BigInt(last);
const endBlock = await pub.getBlock({ blockNumber });
const appLogs = await pub.getLogs({
  address: mandate.address,
  fromBlock: BigInt(first),
  toBlock: blockNumber,
});
const seenLogs = new Set();
const observed = new Set();
const requests = new Map(), terms = new Set();
let policyInputs, configuredRoster;
for (let start = first; start <= last; start += 8) {
  const blocks = await Promise.all(
    Array.from(
      { length: Math.min(8, last - start + 1) },
      (_, i) =>
        pub.getBlock({
          blockNumber: BigInt(start + i),
          includeTransactions: true,
        }),
    ),
  );
  for (const block of blocks) {
    const receipts = await Promise.all(
      block.transactions.map((tx) =>
        pub.getTransactionReceipt({ hash: tx.hash })
      ),
    );
    for (const [i, tx] of block.transactions.entries()) {
      const receipt = receipts[i];
      assert.equal(receipt.blockHash, block.hash);
      inspect("transactions", [], tx);
      inspect("receipts", [], receipt);
      inspect("transactionInputs", [tx.input]);
      inspect("receiptBlooms", [receipt.logsBloom]);
      for (const log of receipt.logs) {
        inspect("eventTopicsAndData", [...log.topics, log.data]);
        if (same(log.address, mandate.address)) {
          seenLogs.add(tx.hash + "/" + log.logIndex);
        }
      }
      if (
        same(tx.to, mandate.address) ||
        same(receipt.contractAddress, mandate.address) ||
        receipt.logs.some((l) => same(l.address, mandate.address)) ||
        [mandate.wrap, run.receipt.batch.tx, run.receipt.check.tx].includes(
          tx.hash,
        )
      ) observed.add(tx.hash);
      if (tx.hash === mandate.configuration) {
        const call = decodeFunctionData({ abi, data: tx.input });
        assert.equal(call.functionName, "configure");
        configuredRoster = call.args[1];
        const external = [
          call.args[0].handle,
          ...configuredRoster.map((r) => r.member),
        ];
        const ops = parseEventLogs({
          abi,
          eventName: "FheOp",
          logs: receipt.logs.filter((l) => same(l.address, dep.executor)),
        });
        assert.equal(ops.length, 4);
        assert.deepEqual(ops.map((e) => e.args.c), external);
        assert(
          ops.every((e) =>
            e.args.op === 7 && same(e.args.caller, mandate.address)
          ),
        );
        policyInputs = ops.map((e) => e.args.result);
      }
      if (
        same(tx.to, mandate.address) && tx.hash !== mandate.configuration &&
        receipt.status === "success"
      ) {
        const checks = parseEventLogs({
          abi,
          eventName: "CheckRequested",
          logs: receipt.logs.filter((l) => same(l.address, mandate.address)),
        });
        if (checks.length) {
          terms.add(decodeFunctionData({ abi, data: tx.input }).args[0].terms);
          for (const { args } of checks) requests.set(args.id, args.quote);
        }
      }
    }
  }
}
assert.deepEqual(
  seenLogs,
  new Set(appLogs.map((l) => l.transactionHash + "/" + l.logIndex)),
);
assert(policyInputs && configuredRoster && requests.size > 0);
const layoutSlot = (type, key, index) =>
  keccak256(
    encodeAbiParameters([{ type }, { type: "uint256" }], [key, BigInt(index)]),
  );
const slots = [];
async function slot(label, key, expected) {
  const word = await pub.getStorageAt({
    address: mandate.address,
    slot: key,
    blockNumber,
  });
  assert.equal(word?.toLowerCase(), expected.toLowerCase(), label);
  inspect("mandateStorageWords", [word]);
  slots.push({ label, slot: key, word });
}
for (const i of [0, 1, 4, 5]) {
  await slot("mapping root " + i, toHex(i, { size: 32 }), zero);
}
await slot("ceiling handle", toHex(2, { size: 32 }), policyInputs[0]);
await slot("consumed flag", toHex(3, { size: 32 }), toHex(1, { size: 32 }));
await slot(
  "FHE executor",
  "0xba579a85b77333168b91bb6bc4793f1aa5c8b21227cfee096c69bb8605df6500",
  toHex(BigInt(dep.executor), { size: 32 }),
);
for (const [i, row] of configuredRoster.entries()) {
  assert(same(row.payee, mandate.payees[i]));
  await slot(
    "supplier signing key hash",
    layoutSlot("address", row.payee, 0),
    row.signingKeyHash,
  );
  await slot(
    "membership handle",
    layoutSlot("address", row.payee, 1),
    policyInputs[i + 1],
  );
}
for (const term of terms) {
  await slot(
    "used session",
    layoutSlot("bytes32", term, 4),
    toHex(1, { size: 32 }),
  );
}
for (const [id, quote] of requests) {
  await slot("requested quote", layoutSlot("uint256", id, 5), quote);
}
for (const handle of policyInputs) {
  const call = { address: dep.executor, abi, blockNumber };
  assert.equal(
    await pub.readContract({
      ...call,
      functionName: "isAllowed",
      args: [handle, mandate.address],
    }),
    true,
  );
  assert.equal(
    await pub.readContract({
      ...call,
      functionName: "isAllowed",
      args: [handle, mandate.agent],
    }),
    false,
  );
  assert.equal(
    await pub.readContract({
      ...call,
      functionName: "publicDecryptable",
      args: [handle],
    }),
    false,
  );
}
const providerRows = ["stress-results", "stress-settlement"].flatMap((name) =>
  read("docs/proof/" + name + ".json").results
).filter((r) => r.requests);
const responseIds = new Set(providerRows.flatMap((r) => r.responses));
assert.equal(
  responseIds.size,
  providerRows.reduce((n, r) => n + r.requests, 0),
);
function hasPolicyField(obj) {
  if (!obj || typeof obj !== "object") return false;
  return Object.entries(obj).some(([k, v]) =>
    /^(ceiling|members|allowlist|policyFile|ownerKey)$/i.test(k) ||
    hasPolicyField(v)
  );
}
assert(!hasPolicyField(session));
for (const e of session.events) inspect("publicSignedEvents", [], e);
const accounts = read("docs/proof/diana-accounts.json");
const nativeAnchors = [
  mandate.funding.hash,
  run.window.hash,
  run.relay.window.hash,
];
for (const hash of nativeAnchors) {
  const res = await fetch(
    "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/" + hash,
    { signal: AbortSignal.timeout(30000) },
  );
  assert(res.ok);
  const body = await res.json();
  assert.equal(body.tx_response.txhash, hash);
  assert.equal(Number(body.tx_response.code), 0);
  inspect("nativeAnchorTransactions", [], body);
}
const legacyWindow = read("docs/proof/diana-checkout.json").windows.agentWindow;
const expiryHeight = Number(legacyWindow.expiry_height);
const expired = await fetch(
  "https://api-testnet.qore.host/qorechain/pqc/v1/evm_window/" +
    accounts.accounts.agent.bech32,
  {
    headers: { "x-cosmos-block-height": String(last) },
    signal: AbortSignal.timeout(30000),
  },
);
assert(expired.ok);
assert.equal(expired.headers.get("x-cosmos-block-height"), String(last));
const expiredState = await expired.json();
assert.equal(expiredState.opened_height, legacyWindow.opened_height);
assert(
  last > expiryHeight && !expiredState.live &&
    Number(expiredState.remaining_blocks) === 0,
);

const report = {
  chainId: 9800,
  mandate: mandate.address,
  firstBlock: first,
  lastBlock: last,
  lastBlockHash: endBlock.hash,
  blocksInspected: last - first + 1,
  surfaces,
  associatedTransactions: [...observed],
  mandateLogs: appLogs.length,
  slots,
  nativeAnchors,
  expiredWindow: {
    account: accounts.accounts.agent.bech32,
    heightRequested: last,
    heightReturned: expired.headers.get("x-cosmos-block-height"),
    expiryHeight,
    live: expiredState.live,
    remainingBlocks: expiredState.remaining_blocks,
  },
  policyInputs,
  agentReadGrants: 0,
  publicPolicyHandles: 0,
  model: {
    recordedNegotiations: providerRows.length,
    distinctResponses: responseIds.size,
    requestCanaryMatches: providerRows.reduce((n, r) => n + r.inputMatches, 0),
    responseCanaryMatches: providerRows.reduce(
      (n, r) => n + r.outputMatches,
      0,
    ),
    hostedSession: run.id,
    publicSignedEvents: session.events.length,
    namedPolicyFields: 0,
  },
  findings: [
    "The original hosted provisioner published the demo eligibility vector and ceiling range.",
    "A public quote and settled zero bit disclose the actual payment.",
    "The model-only test passes an independent canary. The settlement sweep passes its real test ceiling to its in-process auditor.",
    "Raw historical provider payloads, process memory, private operator logs and arbitrary mapping preimages cannot be reconstructed from these receipts.",
  ],
};
assert.equal((await pub.getBlock({ blockNumber })).hash, endBlock.hash);
console.log(JSON.stringify(report, null, 2));
