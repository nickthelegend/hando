// Boot a fresh private QoreChain. Exercise native escrow with the Fhish evaluator and two share holders.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { mldsa87 } from "@qorechain/pqc";

const project = fileURLToPath(new URL("../../", import.meta.url));
const vendor = path.join(project, "vendor/fhish");
const deps = createRequire(path.join(vendor, "cosmos/package.json"));
const {
  EthNativeSigner,
  openEvmWindowMsg,
  buildRegisterPqcKeyMsg,
  signProofOfPossession,
  unifiedAccountFromSeed,
} = deps("@qorechain/sdk");
const { StargateClient, defaultRegistryTypes } = deps("@cosmjs/stargate");
const { Registry } = deps("@cosmjs/proto-signing");
const { connectNative } = await import(
  pathToFileURL(path.join(vendor, "cosmos/transport.mjs"))
);
const { cosmosAdapter, frame } = await import(
  pathToFileURL(path.join(vendor, "packages/node/src/cosmos.mjs"))
);
const { withdrawalMember } = await import(
  pathToFileURL(path.join(vendor, "cosmos/committee.mjs"))
);
const { startEngines } = await import(
  pathToFileURL(
    path.join(vendor, "packages/node/test/production/engine-fixture.mjs"),
  )
);
const { encrypt } = await import(
  pathToFileURL(path.join(vendor, "packages/node/src/client.mjs"))
);
const chainId = "qorechain-devnet",
  rpc = "http://127.0.0.1:27657",
  rest = "http://127.0.0.1:14317";
const identities = () =>
  unifiedAccountFromSeed(randomBytes(32), { pqcSecret: randomBytes(32) });
const owner = identities(),
  agent = identities(),
  mill = identities().cosmos,
  other = identities().cosmos;
const base = process.env.FHISH_NATIVE_TEST_TMP || os.tmpdir();
const work = fs.mkdtempSync(path.join(base, "hando-qore-"));
const home = path.join(work, "home");
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const u64 = (n) => {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(n));
  return bytes;
};
const log = fs.openSync(path.join(work, "validator.log"), "wx", 0o600);
const validator = spawn(path.join(vendor, "cosmos/scripts/localnet.sh"), [
  home,
  owner.cosmos,
], { stdio: ["ignore", log, log] });
const stopped = new Promise((resolve) => validator.once("close", resolve));
const evidence = { chainId, transactions: [], purchases: [] };
function record(step, tx) {
  assert.equal(tx.code, 0, step);
  console.error(step + " confirmed at private block " + tx.height);
  evidence.transactions.push({
    step,
    tx: tx.transactionHash,
    height: tx.height,
    gasUsed: String(tx.gasUsed),
  });
  return tx;
}
const attr = (tx, key) =>
  tx.events.flatMap((e) => e.attributes).find((a) => a.key === key)?.value;
let reader, ownerClient, agentClient, fleet;
try {
  const deadline = Date.now() + 150000;
  while (true) {
    if (validator.exitCode !== null || Date.now() > deadline) {
      throw Error("Private validator failed to produce a block");
    }
    const status = await fetch(rpc + "/status", {
      signal: AbortSignal.timeout(1000),
    }).then((r) => r.json()).catch(() => null);
    if (Number(status?.result?.sync_info?.latest_block_height) > 1) {
      assert.equal(status.result.node_info.network, chainId);
      break;
    }
    await wait(400);
  }
  reader = await StargateClient.connect(rpc);
  async function accountState(account) {
    const response = await fetch(
      rest + "/cosmos/auth/v1beta1/accounts/" + account.cosmos,
    );
    assert(response.ok);
    const raw = (await response.json()).account;
    return raw.base_account ?? raw;
  }
  async function register(account, label) {
    const base = await accountState(account);
    const reg = buildRegisterPqcKeyMsg(account.cosmos, {
      pqcKeypair: account.pqc,
      ecdsaPubkey: Buffer.from(account.publicKey.slice(2), "hex"),
      proofOfPossession: signProofOfPossession({
        chainId,
        account: account.cosmos,
        keypair: account.pqc,
      }),
    });
    record(
      label,
      await new EthNativeSigner(account, { signMode: "classical" })
        .signAndBroadcast(reader, {
          chainId,
          messages: [reg],
          accountNumber: BigInt(base.account_number),
          sequence: BigInt(base.sequence),
          fee: { amount: [{ denom: "uqor", amount: "120000" }], gas: "800000" },
        }),
    );
    return connectNative({ rpc, rest, chainId, account });
  }
  ownerClient = await register(owner, "register owner");
  const accountBase = await accountState(owner);
  const bankSigner = new EthNativeSigner(owner, {
    rest,
    registry: new Registry(defaultRegistryTypes),
  });
  record(
    "fund local agent",
    await bankSigner.signAndBroadcast(reader, {
      chainId,
      accountNumber: BigInt(accountBase.account_number),
      sequence: BigInt(accountBase.sequence),
      fee: { amount: [{ denom: "uqor", amount: "300000" }], gas: "2000000" },
      messages: [{
        typeUrl: "/cosmos.bank.v1beta1.MsgSend",
        value: {
          fromAddress: owner.cosmos,
          toAddress: agent.cosmos,
          amount: [{ denom: "uqor", amount: "20000000" }],
        },
      }],
    }),
  );
  agentClient = await register(agent, "register agent");
  const grant = record(
    "open expiring agent window",
    await agentClient.transact([openEvmWindowMsg({
      sender: agent.cosmos,
      blocks: 8,
      maxTxs: 1,
      maxValue: 1000000,
      allowedTargets: ["0x0000000000000000000000000000000000000a01"],
    })]),
  );
  async function windowState() {
    const r = await fetch(
      rest + "/qorechain/pqc/v1/evm_window/" + agent.cosmos,
      { signal: AbortSignal.timeout(5000) },
    );
    assert(r.ok);
    return r.json();
  }
  const open = await windowState();
  assert(open.live && open.remaining_txs === "1");
  const expiresBy = Date.now() + 90000;
  while (
    Number((await reader.getBlock()).header.height) <=
      Number(open.expiry_height)
  ) {
    assert(Date.now() < expiresBy, "local blocks stalled before window expiry");
    await wait(500);
  }
  const expired = await windowState();
  assert(
    !expired.live && expired.used_txs === "0" &&
      expired.remaining_blocks === "0",
  );
  evidence.expiredWindow = {
    tx: grant.transactionHash,
    opened: open.opened_height,
    expires: expired.expiry_height,
    used: expired.used_txs,
    live: expired.live,
  };

  async function store(file, label) {
    const bytes = fs.readFileSync(file);
    const res = record(
      "store " + label,
      await ownerClient.transact([{
        typeUrl: "/cosmwasm.wasm.v1.MsgStoreCode",
        value: { sender: owner.cosmos, wasmByteCode: gzipSync(bytes) },
      }]),
    );
    const codeId = attr(res, "code_id");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const response = await fetch(rest + "/cosmwasm/wasm/v1/code/" + codeId);
    assert(response.ok);
    assert.equal((await response.json()).code_info.data_hash.toLowerCase(), sha256);
    return { codeId, sha256 };
  }
  evidence.fhish = await store(
    path.join(vendor, "cosmos/artifacts/fhish_native.wasm"),
    "Fhish",
  );
  evidence.hando = await store(
    new URL("../artifacts/hando_mandate.wasm", import.meta.url),
    "Hando",
  );
  async function instance(codeId, label, msg, funds = []) {
    const res = record(
      "instantiate " + label,
      await ownerClient.transact([{
        typeUrl: "/cosmwasm.wasm.v1.MsgInstantiateContract",
        value: {
          sender: owner.cosmos,
          codeId: BigInt(codeId),
          label,
          msg: Buffer.from(JSON.stringify(msg)),
          funds,
        },
      }]),
    );
    return attr(res, "_contract_address");
  }
  const keySet = JSON.parse(
    fs.readFileSync(
      path.join(vendor, ".data/local/keys/tfhe/key_set.json"),
    ),
  ).key_set_id;
  const attester = mldsa87.keygen(),
    members = Array.from({ length: 3 }, () => mldsa87.keygen());
  const settlement = await instance(evidence.fhish.codeId, "settlement", {
    settlement: { signer: b64(attester.publicKey), key_set: keySet },
  });
  const oracle = await instance(evidence.fhish.codeId, "oracle", {
    oracle: { settlement, members: members.map((k) => b64(k.publicKey)) },
  });
  fleet = await startEngines();
  const nodes = await Promise.all(
    [0, 1].map((i) => fleet.spawnEngine({ lazy: true, nodeIndex: i })),
  );
  const agentAuth = mldsa87.keygen(), seller = mldsa87.keygen();
  for (
    const [label, price, expected] of [["over ceiling", 9, 0], [
      "at ceiling",
      8,
      8,
    ]]
  ) {
    const source = await instance(evidence.hando.codeId, label, {
      oracle,
      agent: agent.cosmos,
      agent_key: b64(agentAuth.publicKey),
    }, [{ denom: "uqor", amount: "30" }]);
    const adapter = cosmosAdapter({
      chain: ownerClient,
      chainId,
      source,
      settlement,
      keySet,
      attester,
      engine: fleet.evaluator,
    });
    await adapter.validate();
    const input = (v) => adapter.attest(owner.cosmos, encrypt("local", 5, v));
    const ceiling = await input(8);
    const candidates = [
      { payee: mill, key: b64(seller.publicKey), member: await input(1) },
      { payee: other, key: b64(mldsa87.keygen().publicKey), member: await input(0) },
    ];
    for (const [index, attestation] of [ceiling, ...candidates.map((c) => c.member)].entries()) {
      record(label + " prepare input " + index, await ownerClient.execute(source, {
        prepare_input: { input: attestation },
      }));
    }
    record(label + " configure", await ownerClient.execute(source, { configure: { ceiling, candidates } }));
    const lastBlock = await reader.getBlock();
    const expires = Math.floor(Date.parse(lastBlock.header.time) / 1000) + 240;
    const terms = randomBytes(32);
    const quote = frame(
      "hando.native/offer/v1",
      chainId,
      source,
      mill,
      u64(price),
      u64(expires),
      terms,
    );
    const order = frame("hando.native/order/v1", chainId, source, quote);
    const before = BigInt((await reader.getBalance(mill, "uqor")).amount);
    const offer = { payee: mill, price: String(price), expires: String(expires), terms: terms.toString("hex") };
    const sellerSignature = b64(mldsa87.sign(seller.secretKey, quote));
    record(label + " verify supplier offer", await agentClient.execute(source, {
      prepare_offer: { offer, seller_signature: sellerSignature },
    }));
    const submit = record(label + " signed order", await agentClient.execute(source, {
      accept: { offer, seller_signature: sellerSignature, agent_signature: b64(mldsa87.sign(agentAuth.secretKey, order)) },
    }));
    const handle = attr(submit, "movement");
    record(label + " batch", await adapter.flush());
    const committee = nodes.map((engine, index) =>
      withdrawalMember({
        chain: ownerClient,
        chainId,
        source,
        oracle,
        settlement,
        keySet,
        index,
        keys: members[index],
        engine,
      })
    );
    for (let i = 0; i < 2; i++) {
      const vote = await committee[i].vote(handle, committee[1 - i].partial);
      record(label + " vote " + i, await ownerClient.execute(oracle, vote));
    }
    const { paid } = await ownerClient.query(oracle, {
      receipt: { source, handle },
    });
    const after = BigInt((await reader.getBalance(mill, "uqor")).amount);
    assert.equal(paid, String(expected));
    assert.equal(after - before, BigInt(expected));
    assert.equal((await reader.getBalance(source, "uqor")).amount, "0");
    evidence.purchases.push({
      label,
      source,
      price,
      handle,
      paid,
      bankDelta: String(after - before),
    });
  }
  const report = JSON.stringify(evidence, null, 2) + "\n";
  if (process.env.HANDO_VALIDATOR_PROOF) {
    fs.writeFileSync(process.env.HANDO_VALIDATOR_PROOF, report);
  } else process.stdout.write(report);
} finally {
  agentClient?.close();
  ownerClient?.close();
  reader?.disconnect();
  await fleet?.close();
  if (validator.exitCode === null && validator.signalCode === null) {
    validator.kill("SIGTERM");
  }
  await stopped;
  fs.closeSync(log);
  if (process.env.HANDO_VALIDATOR_LOG) {
    fs.copyFileSync(
      path.join(work, "validator.log"),
      process.env.HANDO_VALIDATOR_LOG,
    );
  }
  fs.rmSync(work, { recursive: true, force: true });
}
