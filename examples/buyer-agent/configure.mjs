// Run in the owner process from the repository root. No owner credential is needed in the chat server.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  hexToBytes,
  decodeFunctionData,
  parseAbi,
  parseEventLogs,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  evmToQor,
  signAuthenticatorLinkEip191,
  revokeAuthenticatorMsg,
} from "@qorechain/sdk";
import { mldsa87 } from "@qorechain/pqc";
import {
  DIANA,
  demoMarket,
  dianaSender,
  dianaWindow,
  dianaNativeBroadcast,
  keyHash,
} from "@hando/sdk";
import { prepareOwner } from "./agent.mjs";
process.umask(0o077);
const env = (name) => {
  if (!process.env[name]) throw Error("Set " + name);
  return process.env[name];
};
const read = (file) => JSON.parse(fs.readFileSync(file));
const config = read(env("BB_DIANA_CONFIG"));
const directory = path.resolve(env("HANDO_OWNER_STATE"));
fs.mkdirSync(directory, { mode: 0o700, recursive: true });
const journal = path.join(directory, "owner-journal.json");
const state = fs.existsSync(journal) ? read(journal) : {};
async function once(key, work) {
  if (state[key] === undefined) {
    state[key] = await work();
    fs.writeFileSync(journal + ".tmp", JSON.stringify(state, null, 2));
    fs.renameSync(journal + ".tmp", journal);
  }
  return state[key];
}
const readKey = (file) => fs.readFileSync(file, "utf8").trim();
const seed = (file) =>
  mldsa87.keygen(hexToBytes("0x" + readKey(file).replace(/^0x/, "")));
const owner = privateKeyToAccount(readKey(config.owner.evmKeyFile)),
  agent = privateKeyToAccount(readKey(config.agent.evmKeyFile));
const chain = defineChain({
  id: 9800,
  name: "Diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [DIANA.rpcUrl] } },
});
const pub = createPublicClient({ chain, transport: http(DIANA.rpcUrl) });
const client = {
  pub,
  account: owner,
  wallet: createWalletClient({
    chain,
    account: owner,
    transport: http(DIANA.rpcUrl),
  }),
};
const flow = process.argv[2] || "configure";
const funded = read("docs/proof/hosted-mandate.json"),
  artifact = read("out/NativeJudgeDesk.sol/NativeJudgeDesk.json");
const ownerNative = dianaNativeBroadcast({
  ...config.owner,
  maxFeeUqor: 60_000n,
});
const agentAddress = evmToQor(agent.address),
  ownerAddress = evmToQor(owner.address);
const proof = signAuthenticatorLinkEip191({
  chainId: "qorechain-diana",
  account: ownerAddress,
  privateKey: readKey(config.agent.evmKeyFile),
});
const mined = async (hash) => {
  const r = await pub.waitForTransactionReceipt({ hash });
  assert.equal(r.status, "success", hash);
  return r;
};
async function main() {
  assert.equal(await pub.getChainId(), 9800);
  if (flow === "revoke") {
    if (!state.creation || !state.registration)
      throw Error("This journal has no registered authenticator.");
    if (state.revocation) {
      console.log("Already revoked", state.revocation);
      return;
    }
    const mandate = (await mined(state.creation)).contractAddress.toLowerCase();
    const response = await fetch(
      "https://api-testnet.qore.host/qorechain/abstractaccount/v1/accounts/" +
        ownerAddress +
        "/spending_rules",
    );
    assert(response.ok, "Diana spending rules are unavailable.");
    const rules = (await response.json()).rules.filter((r) => r.enabled);
    assert(
      rules.length === 1 &&
        rules[0].allowed_evm_calls.length === 1 &&
        rules[0].allowed_evm_calls[0].split("/")[0] === mandate,
      "The current authenticator rule belongs to another mandate.",
    );
    const msg = revokeAuthenticatorMsg({
      owner: ownerAddress,
      account: ownerAddress,
      scheme: proof.scheme,
      pubkey: proof.pubkey,
    });
    console.log("Revoked", await once("revocation", () => ownerNative([msg])));
    return;
  }
  assert(["deploy", "seal", "configure"].includes(flow));
  if (!state.creation) {
    // Contract creation needs an owner window with an empty target list.
    const { openWindow } = await import("../../scripts/window.mjs");
    await once("deploymentWindow", () =>
      openWindow(config.owner, owner.address, [], 1, 200, 30_000n),
    );
    await once("creation", () =>
      dianaSender(
        client,
        250_000_000_000_000_000n,
      )({
        abi: artifact.abi,
        bytecode: artifact.bytecode.object,
        args: [
          funded.cash,
          agent.address,
          keyHash(seed(config.agent.pqSeedFile)),
        ],
      }),
    );
  }
  const mandate = (await mined(state.creation)).contractAddress;
  if (flow === "deploy") {
    console.log("Deployed", mandate);
    return;
  }
  const market = demoMarket({
    payees: config.payees,
    keys: env("HANDO_SUPPLIER_SEED_FILES").split(",").map(seed),
  });
  const inputsFile = path.join(directory, "sealed.json");
  const reviveBytes = (_, v) =>
    v?.base64 ? Buffer.from(v.base64, "base64") : v;
  const serialize = (_, v) =>
    typeof v === "bigint"
      ? String(v)
      : v instanceof Uint8Array
        ? { base64: Buffer.from(v).toString("base64") }
        : v;
  let tx;
  if (fs.existsSync(inputsFile)) {
    tx = JSON.parse(fs.readFileSync(inputsFile), reviveBytes);
  } else {
    const policy = read(env("HANDO_HOST_POLICY"));
    tx = await prepareOwner({
      mandate,
      ceiling: policy.ceiling,
      suppliers: market.suppliers,
      allowedSuppliers: market.suppliers
        .filter((_, i) => policy.members[i])
        .map((s) => s.payee),
      pub,
      nativeCap: {
        dailyUqor: "80",
        perOrderUqor: "20",
        expiryUnix: Math.floor(Date.now() / 1000) + 6 * 3600,
        proof,
        replaceInactiveRule: true,
      },
    });
    fs.writeFileSync(inputsFile + ".tmp", JSON.stringify(tx, serialize));
    fs.renameSync(inputsFile + ".tmp", inputsFile);
  }
  if (
    tx.to.toLowerCase() !== mandate.toLowerCase() ||
    tx.from.toLowerCase() !== owner.address.toLowerCase()
  ) {
    throw Error(
      "The sealed configuration is bound to a different owner or mandate.",
    );
  }
  await once("registration", () => ownerNative(tx.nativeMessages));
  if (flow === "seal") {
    console.log(
      "Sealed four owner inputs; registered the native spending rule on Diana",
      state.registration,
    );
    return;
  }
  if (!state.configuration) {
    await once("configWindow", () =>
      dianaWindow({ ...config.owner, maxFeeUqor: 30_000n, blocks: 1200 })({
        mandate,
        account: owner.address,
      }),
    );
    const call = decodeFunctionData({ abi: artifact.abi, data: tx.data });
    await once("configuration", () =>
      dianaSender(
        client,
        240_000_000_000_000_000n,
      )({ address: mandate, abi: artifact.abi, ...call }),
    );
  }
  const receipt = await mined(state.configuration);
  const abi = parseAbi([
    "event FheOp(uint64 indexed seq,uint8 op,bytes32 a,bytes32 b,bytes32 c,bytes32 indexed result,address indexed caller,bytes32 acc)",
  ]);
  const inputs = parseEventLogs({
    abi,
    logs: receipt.logs.filter(
      (l) => l.address.toLowerCase() === DIANA.executor,
    ),
    eventName: "FheOp",
  }).filter(
    (l) =>
      l.args.op === 7 && l.args.caller.toLowerCase() === mandate.toLowerCase(),
  );
  assert.equal(inputs.length, 4);
  const manifest = {
    chainId: 9800,
    address: mandate,
    creation: state.creation,
    configuration: state.configuration,
    registration: state.registration,
    owner: owner.address,
    agent: agent.address,
    relayer: agentAddress,
    native: true,
    ceilingHandle: inputs[0].args.result,
    payees: config.payees,
    cash: funded.cash,
    settlement: funded.settlement,
    oracle: funded.oracle,
    unit: funded.unit,
  };
  fs.writeFileSync(
    path.join(directory, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log("Configured", mandate, "on Diana");
}
main().catch((e) => {
  console.error(
    String(e.shortMessage || e.message)
      .split("\n")[0]
      .slice(0, 400),
  );
  process.exitCode = 1;
});
