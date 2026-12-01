import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import {
  decodeEventLog,
  keccak256,
  toHex,
  stringToHex,
  zeroAddress,
  parseEther,
} from "viem";
import { generatePrivateKey } from "viem/accounts";
import { mldsa87 } from "@qorechain/pqc";
import { generateSealKeys } from "@qorechain/qoreseal";
import * as wasm from "node-tfhe";
import {
  ROOT,
  clients,
  artifact,
  abi,
  loadDeployment,
} from "@fhish/node/src/lib.mjs";
import { deploy, accountKeys } from "@fhish/node/src/deploy.mjs";
import {
  registerSealKey,
  fetchPublicKey,
  encryptWasm,
  submitInput,
  userDecrypt,
} from "@fhish/node/src/client.mjs";
import { checkoutJournal, persistentKey, sendEvm } from "./diana-session.mjs";
import { attestDianaInput, dianaProofKeys, inputScheme, proveDianaInput } from "./diana-input.mjs";
import { openWindow } from "./window.mjs";
import { verifyOwnerLimit, publicKeyHash } from "./kits/owner-limit.mjs";
import { verifyMessages } from "./verify.mjs";
import {
  ledger,
  negotiate,
  keypair,
  signed,
  names,
} from "../agent/negotiate.mjs";

const network = process.argv[2] ?? "local";
assert(["local", "diana"].includes(network));
const local = network === "local";
const stress = process.argv.includes("--stress");
assert(!stress || (local && process.argv.includes("--isolated")));
const relayer =
  process.env.BB_RELAYER ?? (local ? "http://127.0.0.1:8701" : "https://fhish-api.201-18-198-162.sslip.io");
const nodeUrls = [0, 1, 2].map(
  (i) => "http://127.0.0.1:" + ((local ? 8710 : 8821) + i),
);
const diana =
  !local &&
  JSON.parse(
    fs.readFileSync(
      process.env.BB_DIANA_CONFIG ??
        (() => {
          throw Error(
            "Setup required · BB_DIANA_CONFIG with funded owner and scoped agent signers",
          );
        })(),
    ),
  );
const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const services = [];
let scratch, log;
async function stack() {
  if (local && process.argv.includes("--isolated")) {
    // The published package accepts independent deployment and state directories.
    // Existing shares must be present before starting nodes (otherwise Fhish materializes them).
    const { startDevchain } = await import(
      "../vendor/fhish/packages/devchain/src/server.mjs"
    );
    const { startCoprocessor } = await import(
      "@fhish/node/src/coprocessor.mjs"
    );
    const { startNode } = await import("@fhish/node/src/kms-node.mjs");
    const keys = accountKeys("local");
    const keyDir = path.join(ROOT, ".data/local/keys");
    for (let i = 0; i < 3; i++)
      fs.accessSync(path.join(keyDir, "node" + i, "shares.sealed"));
    scratch = fs.mkdtempSync(path.resolve(".bb-state-"));
    fs.symlinkSync(keyDir, path.join(scratch, "keys"));
    services.push(await startDevchain({ port: 8645 }));
    const deployment = await deploy("local", { writeManifest: false });
    services.push(
      await startCoprocessor({
        deployment,
        dataDir: scratch,
        privateKey: keys.coprocessor,
        batchEveryMs: 1000,
      }),
    );
    for (let i = 0; i < 3; i++)
      services.push(
        await startNode({
          index: i,
          port: 8710 + i,
          deployment,
          dataDir: scratch,
          privateKey: keys["node" + i],
          peers: nodeUrls.filter((_, j) => i !== j),
          coprocessorUrl: relayer,
        }),
      );
    return deployment;
  }
  return loadDeployment(network);
}

async function main() {
  execFileSync("forge", ["build", "--offline", "--skip", "test"], {
    stdio: "inherit",
  });
  const fhishContracts = path.join(ROOT, "packages/contracts");
  const required = ["FhishSettlement", "EncryptedScore"];
  if (required.some((name) =>
    !fs.existsSync(path.join(fhishContracts, "out", name + ".sol", name + ".json"))
  )) {
    execFileSync("forge", ["build", "--offline", "--skip", "test"], {
      cwd: fhishContracts,
      stdio: "inherit",
    });
  }
  const name = stress ? "JudgeDesk" : "HandoMandate";
  const contract = json(`out/${name}.sol/${name}.json`);
  const dep = await stack();
  const st = await (await fetch(relayer + "/status")).json();
  assert.equal(st.network, network);
  assert.equal(st.executor.toLowerCase(), dep.executor.toLowerCase());
  assert.equal(st.settlement.toLowerCase(), dep.settlement.toLowerCase());
  const { pub } = clients(network);
  assert.equal(await pub.getChainId(), dep.chainId);
  const owner = clients(
    network,
    local
      ? generatePrivateKey()
      : fs.readFileSync(diana.owner.evmKeyFile, "utf8").trim(),
  );
  const agent = clients(
    network,
    local
      ? accountKeys("local").agent
      : fs.readFileSync(diana.agent.evmKeyFile, "utf8").trim(),
  );
  assert.notEqual(owner.account.address, agent.account.address);
  const operatorDir = local
    ? null
    : path.dirname(path.resolve(process.env.BB_DIANA_CONFIG));
  const checkoutDir = local || !process.argv.includes("--hando")
    ? operatorDir : path.join(operatorDir, "hando-mandate");
  if (checkoutDir) fs.mkdirSync(checkoutDir, { recursive: true, mode: 0o700 });
  const checkpoint = local
    ? undefined
    : checkoutJournal(path.join(checkoutDir, "checkout.json"));
  const once = (label, fn) => (checkpoint ? checkpoint.once(label, fn) : fn());
  // Verify the portable wallet seal before opening a window or spending QOR.
  const sealFile = !local && diana.owner.sealedLimitFile;
  let ownerList;
  if (sealFile) {
    ownerList = await verifyOwnerLimit(json(sealFile), owner.account.address);
    assert.equal(keccak256(await fetchPublicKey(relayer)), publicKeyHash, "Diana encryption key changed");
    assert(checkpoint.state.limitInput, "Fresh Diana configuration requires a mandate-bound proof. Use the owner configuration form or the owner policy file. Portable v1 seals can resume an already attested input.");
  }
  const proofKeys = !local && await dianaProofKeys(relayer + "/keys/public", relayer + "/keys/crs");
  if (!local) {
    assert.equal(st.inputProofScheme, inputScheme, "Diana requires a proof-enabled gateway");
    const fingerprint = ownerList ? keccak256(ownerList) : null;
    if (checkpoint.state.limitInput && !Object.hasOwn(checkpoint.state, "ownerSeal"))
      assert(!fingerprint, "Use a fresh mandate for a new owner seal");
    assert.equal(await once("ownerSeal", () => fingerprint), fingerprint, "The resumed owner seal changed");
  }
  const sellerKeys = names.map((_, i) =>
    local
      ? keypair()
      : persistentKey(path.join(operatorDir, "supplier-" + i + ".pq")),
  );
  const buyerKey = local ? keypair() : persistentKey(diana.agent.pqSeedFile);
  const write = (label, client, call) =>
    once(label, () =>
      local
        ? call.bytecode
          ? client.wallet.deployContract(call)
          : client.wallet.writeContract(call)
        : sendEvm(client, call),
    );
  const publicHash = (k) => keccak256(toHex(k.publicKey));
  async function mined(hash) {
    const r = await pub.waitForTransactionReceipt({ hash: await hash });
    assert.equal(r.status, "success", r.transactionHash);
    return r;
  }
  const ownerSeal = local && generateSealKeys();
  async function provision(c, seal) {
    const faucet = clients("local", accountKeys("local").deployer);
    await mined(
      faucet.wallet.sendTransaction({
        to: c.account.address,
        value: parseEther("1"),
      }),
    );
    const pk = keypair();
    const proof = mldsa87.sign(
      pk.secretKey,
      new TextEncoder().encode(
        "qorechain-pqc-register|98000|" + c.account.address.toLowerCase(),
      ),
    );
    await pub.request({
      method: "qore_devRegisterPqcKey",
      params: [c.account.address, toHex(pk.publicKey), toHex(proof)],
    });
    await registerSealKey({
      pub,
      wallet: c.wallet,
      dep,
      sealKeys: seal,
      mldsa: pk,
    });
  }
  let cash = dep.useCases?.Native;
  let payees;
  if (local) {
    await provision(owner, ownerSeal);
    payees = [];
    for (const name of names) {
      const c = clients("local", generatePrivateKey());
      await provision(c, generateSealKeys());
      payees.push(c.account.address);
    }
    if (!cash) {
      const token = artifact("FhishToken");
      cash = (
        await mined(
          owner.wallet.deployContract({
            ...token,
            args: [
              dep.executor,
              dep.oracle,
              2,
              zeroAddress,
              1n,
              0,
              "Paper credit",
              "PPR",
            ],
            gas: 6000000n,
          }),
        )
      ).contractAddress;
    }
  } else {
    payees = diana.payees;
    assert(
      payees.length === names.length &&
        new Set(payees.map((x) => x.toLowerCase())).size === names.length,
    );
    for (const account of payees)
      assert(
        BigInt(
          await pub.readContract({
            address: dep.sealKeys,
            abi: abi("SealKeyRegistry"),
            functionName: "kemKeyHash",
            args: [account],
          }),
        ) !== 0n,
      );
    await once("creationWindow", () =>
      openWindow(diana.owner, owner.account.address, [], 1, 240),
    );
  }
  const deployed = await mined(
    write("deployment", owner, {
      abi: contract.abi,
      bytecode: contract.bytecode.object,
      args: [cash, agent.account.address, publicHash(buyerKey)],
    }),
  );
  const address = deployed.contractAddress;
  const runId = await once("runId", async () => randomUUID());
  if (!stress) log = ledger(network === "diana" ? "Diana testnet" : "Fhish devchain", runId);
  if (!local)
    await once("ownerWindow", () =>
      openWindow(diana.owner, owner.account.address, [address, cash], 2, 480),
    );
  if (!stress) log.data.deployment = {
    network,
    chainId: dep.chainId,
    address,
    tx: deployed.transactionHash,
    cash,
    settlement: dep.settlement,
  };
  log?.save();
  const base = { address, abi: contract.abi };
  const networkKey = local && await fetchPublicKey(relayer);
  async function seal(label, ty, value) {
    const user = owner.account.address;
    if (local) return submitInput(relayer, {ty, user, app: address, list: await encryptWasm(wasm, networkKey, ty, value)});
    const input = proveDianaInput(wasm, proofKeys, {chainId: dep.chainId, executor: dep.executor, user, app: address}, ty, value);
    fs.writeFileSync(path.join(checkoutDir, label + ".sealed.json"), JSON.stringify(input), { mode: 0o600 });
    return attestDianaInput(pub, relayer, dep.executor, input);
  }
  const sampleMembership = local ? randomInt(1, 1 << names.length) : 0;
  const policyFile = local
    ? process.env.BB_POLICY_FILE
    : diana.owner.policyFile;
  const policy = stress ? {ceiling:randomInt(100000000,999999999),members:[true,true,false]} : policyFile
    ? json(policyFile)
    : {
        ceiling: randomInt(34, 48),
        members: names.map((_, i) => Boolean(sampleMembership & (1 << i))),
      };
  assert(local || policyFile, "Diana requires an explicit owner policy");
  const ceiling = ownerList ? undefined : BigInt(policy.ceiling);
  assert(
    (ownerList || (ceiling >= 0n && ceiling < 2n ** 64n)) &&
      policy.members.length === names.length &&
      policy.members.every((x) => typeof x === "boolean"),
  );
  const limit = await once("limitInput", () => seal("limit", 5, ceiling)),
    candidates = [];
  for (let i = 0; i < names.length; i++) {
    const { handle, proof } = await once("membershipInput" + i, () =>
      seal("member-" + i, 0, policy.members[i]),
    );
    candidates.push({
      payee: payees[i],
      signingKeyHash: publicHash(sellerKeys[i]),
      member: handle,
      proof,
    });
  }
  await mined(
    write("configuration", owner, {
      ...base,
      functionName: "configure",
      args: [limit, candidates],
    }),
  );
  const unit = await pub.readContract({
    address: cash,
    abi: abi("FhishToken"),
    functionName: "unit",
  });
  const funding = 64n * unit; // fixed across orders and independent of the private ceiling
  await mined(
    write("fundMandate", owner, {
      address: cash,
      abi: abi("FhishToken"),
      functionName: "wrap",
      args: [address, funding],
      value: funding,
    }),
  );
  if (stress) {
    const { stressCheckout } = await import("../stress/settle.mjs");
    return stressCheckout({
      pub, agent, base, buyerKey, sellerKeys, payees, ceiling, mined, dep,
    });
  }
  const pick = await once("selected", () =>
    negotiate(log, buyerKey, sellerKeys, { noLLM: process.argv.includes("--no-llm") }),
  );
  log.data.verification = await verifyMessages(log.data, network);
  if (!local)
    log.data.window = await once("agentWindow", () =>
      openWindow(diana.agent, agent.account.address, [address], 1, 120),
    );
  log.save();
  const o = {
    payee: payees[pick.seller],
    price: BigInt(pick.price),
    expires: BigInt(
      await once("expiry", async () =>
        String((await pub.getBlock()).timestamp + 900n),
      ),
    ),
    terms: keccak256(stringToHex(log.data.id + "|one ream of ivory stock")),
  };
  const quote = await pub.readContract({
    ...base,
    functionName: "offerDigest",
    args: [o],
  });
  const seller = signed(sellerKeys[pick.seller], quote);
  const order = signed(
    buyerKey,
    await pub.readContract({
      ...base,
      functionName: "orderDigest",
      args: [quote],
    }),
  );
  const tx = await mined(
    write("accept", agent, {
      ...base,
      functionName: "accept",
      args: [
        o,
        seller.publicKey,
        seller.signature,
        order.publicKey,
        order.signature,
      ],
    }),
  );
  const event = tx.logs
    .filter((l) => l.address.toLowerCase() === address.toLowerCase())
    .map((l) => decodeEventLog({ ...l, abi: contract.abi }))
    .find((l) => l.eventName === "Processed");
  assert.equal(event.args.quote, quote);
  const movement = event.args.encryptedMovement;
  log.data.receipt = {
    tx: tx.transactionHash,
    block: Number(tx.blockNumber),
    movement,
    quote,
  };
  delete log.data.error;
  log.data.status = "Awaiting final batch";
  log.save();
  for (let i = 0; i < 240; i++) {
    const info = await (await fetch(relayer + "/handle/" + movement)).json();
    if (info.batchId != null) {
      if (local) await pub.request({ method: "qore_devMine", params: [6] });
      if (
        await pub.readContract({
          address: dep.settlement,
          abi: abi("FhishSettlement"),
          functionName: "verifyResult",
          args: [
            BigInt(info.batchId),
            BigInt(info.seq),
            movement,
            info.postedDigest,
            info.proof,
          ],
        })
      ) {
        const posted = await (
          await fetch(relayer + "/batch/" + info.batchId)
        ).json();
        const chainBatch = await pub.readContract({
          address: dep.settlement,
          abi: abi("FhishSettlement"),
          functionName: "batches",
          args: [BigInt(info.batchId)],
        });
        assert.equal(posted.root, chainBatch[3]);
        log.data.receipt.batch = {
          ...info,
          root: posted.root,
          tx: posted.tx,
          finalAt: Number(chainBatch[5]),
        };
        log.data.status = "Encrypted result finalized";
        log.save();
        if (local) {
          const committee = json(
            path.join(ROOT, ".data/local/keys/public.json"),
          ).nodes.map((n) => n.mldsaKeyHash);
          const opened = await userDecrypt({
            network,
            pub,
            wallet: owner.wallet,
            dep,
            handle: movement,
            sealKeys: ownerSeal,
            nodeUrls,
            committeeKeyHashes: committee,
          });
          assert.equal(
            BigInt(opened.value),
            policy.members[pick.seller] && o.price <= ceiling ? o.price : 0n,
          );
          log.data.ownerCheck = {
            matched: true,
            nodes: opened.nodes,
            tx: opened.tx,
          };
          log.save();
        }
        return;
      }
    }
    await wait(2000);
  }
  throw Error("Timed out waiting for a final Fhish batch");
}
try {
  await main();
} catch (e) {
  const message = e.shortMessage ?? e.message;
  if (log) {
    log.data.error = message;
    log.save();
  }
  console.error(message);
  process.exitCode = 1;
} finally {
  for (const service of services.reverse()) await service.close();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
}
