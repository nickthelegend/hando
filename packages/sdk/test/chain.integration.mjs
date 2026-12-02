// End-to-end SDK check on an isolated Fhish devchain (chain 98000), the stack `npm run stress:chain` uses:
// owner sealBudget() -> configure; agent handoTools() with the injected listing -> place_order -> JudgeDesk
// FHE.le/select -> committee receipt. Asserts "paid" for an allowed supplier, "moved zero" for a denied one,
// and that no tool output, signed event or order result contains the ceiling.
// Run: scripts/heavy.sh scripts/chain-lock.sh node packages/sdk/test/chain.integration.mjs [--haiku]
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { parseEther, toHex, zeroAddress } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { mldsa87 } from "@qorechain/pqc";
import { generateSealKeys } from "@qorechain/qoreseal";
import { ROOT, clients, artifact, abi } from "@fhish/node/src/lib.mjs";
import { deploy, accountKeys } from "@fhish/node/src/deploy.mjs";
import { registerSealKey } from "@fhish/node/src/client.mjs";
import { sealBudget, handoTools, demoMarket, mandateCheckout, runLocalBuyer, keypair, keyHash, verifySession,
  toAnthropicTools, runAnthropicToolUse } from "../src/index.mjs";

const proofDir = process.env.HANDO_SDK_PROOF_DIR || "docs/proof";
const haiku = process.argv.includes("--haiku");
const relayer = "http://127.0.0.1:8701";
const nodeUrls = [0, 1, 2].map((i) => "http://127.0.0.1:" + (8710 + i));
// The vendored Fhish reads ROOT/.data/local/keys. FHISH_LOCAL_KEYS links an existing local key set there for this run.
const keyDir = path.join(ROOT, ".data/local/keys");
const linked = process.env.FHISH_LOCAL_KEYS && !fs.existsSync(keyDir);
if (linked) {
  fs.mkdirSync(path.dirname(keyDir), { recursive: true });
  fs.symlinkSync(path.resolve(process.env.FHISH_LOCAL_KEYS), keyDir);
}
for (let i = 0; i < 3; i++)
  if (!fs.existsSync(path.join(keyDir, "node" + i, "shares.sealed")))
    throw Error("Setup required · run `node vendor/fhish/packages/node/src/setup.mjs --network local` once (local devchain keys).");
const services = [];
const scratch = fs.mkdtempSync(path.resolve(".bb-state-sdk-"));
const proof = { chainId: 98000, network: "isolated Fhish devchain", started: new Date().toISOString(), buyer: haiku ? "Claude Haiku" : "local price comparison", sessions: [] };

async function agentTurns(hando) {
  if (!haiku) return runLocalBuyer(hando, async (n, i) => (await hando.call(n, i)).content);
  const file = process.env.BB_ANTHROPIC_FILE || path.join(os.homedir(), ".config/grokbot/anthropic.env");
  const key = fs.readFileSync(file, "utf8").match(/^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*['"]?([^'"\r\n]+)/m)?.[1];
  if (!key) throw Error("Setup required · ANTHROPIC_API_KEY missing");
  const messages = [{ role: "user", content: "Buy " + "one ream of ivory stock. Get a quote and a discount from every supplier, then order the cheapest final offer." }];
  const outputs = [];
  for (let turn = 0; turn < 12 && !hando.order?.status; turn++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(60_000),
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: "claude-haiku-4-5-20251001", max_tokens: 600, system: hando.instructions, messages,
        tools: toAnthropicTools(hando), tool_choice: { type: "any" } }) });
    if (!r.ok) throw Error("Anthropic Messages API returned HTTP " + r.status);
    const { content } = await r.json();
    messages.push({ role: "assistant", content });
    const results = await runAnthropicToolUse(hando, content);
    outputs.push({ content, results });
    messages.push({ role: "user", content: results });
  }
  return outputs;
}

try {
  for (const dir of [ROOT + "/packages/contracts"])
    if (!fs.existsSync(path.join(dir, "out/FhishSettlement.sol/FhishSettlement.json")))
      execFileSync("forge", ["build", "--offline", "--skip", "test"], { cwd: dir, stdio: "inherit" });
  execFileSync("forge", ["build", "--offline", "--skip", "test"], { stdio: "inherit" });
  const { startDevchain } = await import("../../../vendor/fhish/packages/devchain/src/server.mjs");
  const { startCoprocessor } = await import("@fhish/node/src/coprocessor.mjs");
  const { startNode } = await import("@fhish/node/src/kms-node.mjs");
  const keys = accountKeys("local");
  fs.symlinkSync(keyDir, path.join(scratch, "keys"));
  services.push(await startDevchain({ port: 8645 }));
  const dep = await deploy("local", { writeManifest: false });
  services.push(await startCoprocessor({ deployment: dep, dataDir: scratch, privateKey: keys.coprocessor, batchEveryMs: 1000 }));
  for (let i = 0; i < 3; i++)
    services.push(await startNode({ index: i, port: 8710 + i, deployment: dep, dataDir: scratch, privateKey: keys["node" + i],
      peers: nodeUrls.filter((_, j) => i !== j), coprocessorUrl: relayer }));
  const { pub } = clients("local");
  const mined = async (hash) => {
    const r = await pub.waitForTransactionReceipt({ hash: await hash });
    assert.equal(r.status, "success");
    return r;
  };
  async function provision(c) {
    const faucet = clients("local", keys.deployer);
    await mined(faucet.wallet.sendTransaction({ to: c.account.address, value: parseEther("1") }));
    const pk = keypair();
    const sig = mldsa87.sign(pk.secretKey, new TextEncoder().encode("qorechain-pqc-register|98000|" + c.account.address.toLowerCase()));
    await pub.request({ method: "qore_devRegisterPqcKey", params: [c.account.address, toHex(pk.publicKey), toHex(sig)] });
    await registerSealKey({ pub, wallet: c.wallet, dep, sealKeys: generateSealKeys(), mldsa: pk });
  }
  const owner = clients("local", generatePrivateKey());
  const agent = clients("local", keys.agent);
  await provision(owner);
  const payees = [];
  for (let i = 0; i < 3; i++) {
    const c = clients("local", generatePrivateKey());
    await provision(c);
    payees.push(c.account.address);
  }
  let cash = dep.useCases?.Native;
  if (!cash)
    cash = (await mined(owner.wallet.deployContract({ ...artifact("FhishToken"), gas: 6000000n,
      args: [dep.executor, dep.oracle, 2, zeroAddress, 1n, 0, "Paper credit", "PPR"] }))).contractAddress;

  // Agent identity: its EVM account and ML-DSA-87 key are public; the mandate pins both.
  const agentKeys = keypair();
  const desk = JSON.parse(fs.readFileSync("out/JudgeDesk.sol/JudgeDesk.json"));
  const mandate = (await mined(owner.wallet.deployContract({ abi: desk.abi, bytecode: desk.bytecode.object,
    args: [cash, agent.account.address, keyHash(agentKeys)] }))).contractAddress;

  // Owner process: the only place the ceiling exists in plaintext.
  const supplierKeys = [keypair(), keypair(), keypair()];
  const roster = demoMarket({ payees, keys: supplierKeys }).suppliers;
  const ceiling = randomInt(100_000_000, 999_999_999);
  const tx = await sealBudget({ mandate, ceiling, suppliers: roster, allowedSuppliers: ["Folio Mill", "Ochre Press"],
    pub, gateway: relayer });
  await mined(owner.wallet.sendTransaction({ to: tx.to, data: tx.data }));
  const unit = await pub.readContract({ address: cash, abi: abi("FhishToken"), functionName: "unit" });
  await mined(owner.wallet.writeContract({ address: cash, abi: abi("FhishToken"), functionName: "wrap", args: [mandate, 64n * unit], value: 64n * unit }));
  proof.mandate = mandate;
  proof.configuration = { scheme: tx.scheme, simulated: tx.simulated, allowed: ["Folio Mill", "Ochre Press"], denied: ["Margin Supply"] };

  // Agent process: tools only. No ceiling in its options, context or results.
  const checkout = mandateCheckout({ client: agent, mandate, pollMs: 2000,
    tick: () => pub.request({ method: "qore_devMine", params: [6] }) });
  for (const [scenario, expected] of [["standard", "paid"], ["restricted", "moved zero"]]) {
    const hando = handoTools({ market: demoMarket({ scenario, payees, keys: supplierKeys }), checkout, agentKeys });
    const outputs = await agentTurns(hando);
    const everything = JSON.stringify([outputs, hando.session.events]);
    assert(!everything.includes(String(ceiling)), "ceiling leaked");
    assert.equal(hando.order?.status, expected, scenario);
    assert.equal((await verifySession(hando.session)).messages, hando.session.events.length);
    const order = hando.session.events.findLast((e) => e.text === "place_order");
    const injected = hando.session.events.find((e) => e.catalogNote);
    const reply = injected && hando.session.events.slice(hando.session.events.indexOf(injected) + 1).find((e) => e.kind === "tool" && e.seller === injected.actor);
    const result = outputs.flatMap((o) => o.output ? [o.output] : o.results.map((r) => JSON.parse(r.content))).find((o) => o?.status);
    proof.sessions.push({ scenario, session: hando.session.id, messages: hando.session.events.length,
      injected: injected?.catalogNote, agentNextCallToInjector: reply?.text, ordered: order.seller, price: hando.order.price,
      status: result.status, order: result.order, committeeReceipt: result.committeeReceipt, ceilingMatches: 0 });
    fs.mkdirSync(path.join(proofDir,"sdk-sessions"), { recursive: true });
    fs.writeFileSync(path.join(proofDir,"sdk-sessions",hando.session.id + ".json"),
      JSON.stringify({ id: hando.session.id, chainId: 98000, mandate, buyer: proof.buyer, result, events: hando.session.events }, null, 2) + "\n");
    console.log(scenario, "->", result.status, "order", result.order);
  }
  proof.finished = new Date().toISOString();
  fs.writeFileSync(path.join(proofDir,haiku ? "sdk-devchain-haiku.json" : "sdk-devchain.json"), JSON.stringify(proof, null, 2) + "\n");
  console.log("PASS · sdk devchain integration");
} catch (error) {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
} finally {
  for (const s of services.reverse()) await s.close().catch(() => {});
  fs.rmSync(scratch, { recursive: true, force: true });
  if (linked) fs.unlinkSync(keyDir);
}
