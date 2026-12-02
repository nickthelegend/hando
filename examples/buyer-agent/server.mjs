// Loopback only. The model gets SDK tool results. Browser clients get a public session view.
import httpServer from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  hexToBytes,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseEventLogs,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mldsa87 } from "@qorechain/pqc";
import {
  DIANA,
  demoMarket,
  keyHash,
  mandateCheckout,
  dianaSender,
  dianaWindow,
  dianaNativeBroadcast,
  verifySession,
} from "@hando/sdk";
import { createBuyer } from "./agent.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const host = "127.0.0.1",
  port = Number(process.env.PORT || 4197);
const origin = "http://" + host + ":" + port;
const publicFiles = new Map([
  ["/", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/style.css", ["style.css", "text/css"]],
]);
const json = (file) => JSON.parse(fs.readFileSync(file));
const cfg =
  process.env.HANDO_BUYER_MANIFEST &&
  fs.existsSync(process.env.HANDO_BUYER_MANIFEST) &&
  json(process.env.HANDO_BUYER_MANIFEST);
const model = "claude-haiku-4-5-20251001";
const stateDir = path.resolve(
  process.env.HANDO_BUYER_STATE || ".hando-buyer-state",
);
fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
const journal = cfg && path.join(stateDir, cfg.address.toLowerCase() + ".json");
let run = journal && fs.existsSync(journal) ? json(journal) : null;
let busy = false;
const shortError = (e) =>
  String(e.shortMessage || e.message)
    .split("\n")[0]
    .slice(0, 500);
function save() {
  fs.writeFileSync(journal + ".tmp", JSON.stringify(run, null, 2) + "\n", {
    mode: 0o600,
  });
  fs.renameSync(journal + ".tmp", journal);
}
function stage(label, fields = {}) {
  run.status = label;
  run.timeline.push({ at: new Date().toISOString(), label, ...fields });
  save();
}
function credential() {
  const file = path.join(os.homedir(), ".config/grokbot/anthropic.env");
  const line = fs
    .readFileSync(file, "utf8")
    .match(/^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.+)$/m);
  if (!line) throw Error("Setup required · ANTHROPIC_API_KEY");
  return line[1].trim().replace(/^(['"])(.*)\1$/, "$2");
}
const envFile = (name) => {
  const file = process.env[name];
  if (!file) throw Error("Setup required · " + name);
  return file;
};
const seed = (file) =>
  mldsa87.keygen(
    hexToBytes("0x" + fs.readFileSync(file, "utf8").trim().replace(/^0x/, "")),
  );
const chain = defineChain({
  id: 9800,
  name: "QoreChain Diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [DIANA.rpcUrl] } },
});
const pub = createPublicClient({ chain, transport: http(DIANA.rpcUrl) });
if (cfg) {
  const configuration = await pub.getTransactionReceipt({
    hash: cfg.configuration,
  });
  const imports = parseEventLogs({
    abi: parseAbi([
      "event FheOp(uint64 indexed seq,uint8 op,bytes32 a,bytes32 b,bytes32 c,bytes32 indexed result,address indexed caller,bytes32 acc)",
    ]),
    logs: configuration.logs.filter((l) =>
      isAddressEqual(l.address, DIANA.executor),
    ),
  }).filter(
    (l) => l.args.op === 7 && isAddressEqual(l.args.caller, cfg.address),
  );
  if (
    (await pub.getChainId()) !== 9800 ||
    configuration.status !== "success" ||
    !isAddressEqual(configuration.to, cfg.address) ||
    !isAddressEqual(configuration.from, cfg.owner) ||
    imports.length !== 1 + cfg.payees.length ||
    imports[0].args.result !== cfg.ceilingHandle
  )
    throw Error(
      "The owner manifest does not match the confirmed Diana configuration.",
    );
}
async function explorer(hash) {
  const url =
    "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?" +
    new URLSearchParams({ query: "ethereum_tx.ethereumTxHash='" + hash + "'" });
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Error("Diana transaction index returned " + r.status);
  const result = (await r.json()).tx_responses?.find((x) =>
    x.events.some(
      (e) =>
        e.type === "ethereum_tx" &&
        e.attributes.some(
          (a) =>
            a.key === "ethereumTxHash" &&
            a.value.toLowerCase() === hash.toLowerCase(),
        ),
    ),
  );
  if (!result || Number(result.code))
    throw Error("Diana explorer receipt is unavailable.");
  return "https://explore.qore.network/tx/" + result.txhash;
}
// The wrapping token uses its encrypted total supply and the recipient's prior
// balance. A missing operand cannot be evaluated, even if Diana accepts the call.
async function waitForOperands(payee) {
  const tokenAbi = parseAbi([
    "function confidentialTotalSupply() view returns(bytes32)",
    "function confidentialBalanceOf(address) view returns(bytes32)",
  ]);
  const firstWait = run.timeline.find(event=>event.label==="Waiting for Fhish to index the token ciphertexts");
  const end = (firstWait ? Date.parse(firstWait.at) : Date.now()) + 40 * 60_000;
  let previous = "";
  do {
    const blockNumber = await pub.getBlockNumber();
    const read = (functionName, args) =>
      pub.readContract({
        address: cfg.cash,
        abi: tokenAbi,
        functionName,
        args,
        blockNumber,
      });
    const handles = [
      ...new Set([
        cfg.ceilingHandle,
        ...(await Promise.all([
          read("confidentialTotalSupply"),
          read("confidentialBalanceOf", [payee]),
          read("confidentialBalanceOf", [cfg.address]),
        ])),
      ]),
    ].filter((h) => !/^0x0+$/.test(h));
    const states = await Promise.all(
      handles.map(async (handle) => {
        const response = await fetch(DIANA.gateway + "/handle/" + handle, {
          signal: AbortSignal.timeout(12_000),
        });
        if (response.status !== 404 && !response.ok)
          throw Error("Fhish handle lookup returned HTTP " + response.status);
        return response.ok ? null : handle;
      }),
    );
    const missing = states.filter(Boolean);
    if (!missing.length) {
      delete run.missingOperands;
      return;
    }
    if (previous !== missing.join(",")) {
      run.missingOperands = { block: Number(blockNumber), handles: missing };
      previous = missing.join(",");
      stage("Waiting for Fhish to index the token ciphertexts");
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  } while (Date.now() < end);
  throw Error(
    "Fhish still lacks a required token ciphertext. The signing host did not reserve funds.",
  );
}
async function completePurchase(result) {
  run.result = result;
  save();
  run.verification = await verifySession(run);
  if (result.order) run.orderExplorer = await explorer(result.order);
  if (result.committeeReceipt)
    run.receiptExplorer = await explorer(result.committeeReceipt);
  stage(result.status);
}
async function buy(prompt, resuming = false) {
  const files = {
    evmKeyFile: envFile("HANDO_AGENT_KEY_FILE"),
    pqSeedFile: envFile("HANDO_AGENT_PQ_SEED_FILE"),
  };
  const account = privateKeyToAccount(
    fs.readFileSync(files.evmKeyFile, "utf8").trim(),
  );
  const client = {
    pub,
    account,
    wallet: createWalletClient({
      chain,
      account,
      transport: http(DIANA.rpcUrl),
    }),
  };
  const market = demoMarket({
    scenario: "standard",
    payees: cfg.payees,
    keys: envFile("HANDO_SUPPLIER_SEED_FILES").split(",").map(seed),
  });
  const send = dianaSender(client, 350_000_000_000_000_000n);
  const open = dianaWindow({ ...files, maxFeeUqor: 30_000n });
  const broadcast = dianaNativeBroadcast({ ...files, maxFeeUqor: 115_000n });
  const settle = mandateCheckout({
    client,
    mandate: cfg.address,
    timeoutMs: 40 * 60_000,
    ...(cfg.native && {
      native: {
        relayer: cfg.relayer,
        authenticator: account,
        submit: async (msg) => {
          // Persist the intent before broadcast. A crash cannot cause a second reservation.
          fs.writeFileSync(journal + ".signing", new Date().toISOString(), {
            flag: "wx",
            mode: 0o600,
          });
          stage("Signing the native purchase authorization");
          const hash = await broadcast([msg]);
          stage("Diana indexed the native execution", { authorization: hash });
          return hash;
        },
      },
    }),
    window: async (ctx) => {
      stage("Opening the agent’s scoped EVM window");
      const r = await open(ctx);
      stage("Window confirmed", { window: r.hash });
      return r;
    },
    send: async (call) => {
      stage("Submitting the signed order");
      const hash = await send(call);
      stage("Waiting for Diana", { order: hash });
      return hash;
    },
    relay: async ({ id, handle, quote }) => {
      if (!run.check) {
        run.check = { id: String(id), handle, quote };
        stage("Waiting for the committee");
      }
      return false; // A separate operator may relay a real committee quorum.
    },
  });
  const agentKeys = seed(files.pqSeedFile);
  const checkout = async (purchase) => {
    await waitForOperands(purchase.payee);
    return settle(purchase);
  };
  if (resuming) {
    const verified = await verifySession(run);
    const chosen = run.events.at(-1);
    if (
      verified.messages !== 13 ||
      chosen.kind !== "tool" ||
      chosen.text !== "place_order"
    )
      throw Error("Incomplete signed purchase journal.");
    const selected = market.suppliers.find((s) => s.name === chosen.seller);
    const final = run.events.find(
      (e) => e.actor === chosen.seller && e.round === "Final",
    );
    if (
      !selected ||
      !final ||
      keccak256(final.auth.publicKey) !== selected.keyHash ||
      keccak256(chosen.auth.publicKey) !== keyHash(agentKeys)
    )
      throw Error(
        "The signed order does not match the configured buyer and supplier identities.",
      );
    delete run.finished;
    delete run.error;
    stage("Resuming the signed purchase before authorization");
    const result = await checkout({
      payee: selected.payee,
      price: final.price,
      session: run,
      agentKeys,
      item: market.item,
      sign: (digest) => market.sign(selected.name, digest),
    });
    return completePurchase({
      seller: selected.name,
      price: final.price,
      ...result,
    });
  }
  const apiKey = credential();
  const { hando, tools, dispatch } = createBuyer({
    market,
    agentKeys,
    checkout,
    onEvent: (event) => {
      run.events.push(event);
      stage(event.kind === "tool" ? event.text : "Signed supplier reply");
    },
  });
  run.id = hando.session.id;
  save();
  const messages = [{ role: "user", content: prompt }];
  for (let i = 0; i < 12; i++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: AbortSignal.timeout(60_000),
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 650,
        system: hando.instructions,
        tools,
        messages,
        tool_choice: { type: "any", disable_parallel_tool_use: true },
      }),
    });
    if (!r.ok) throw Error("Anthropic Messages API returned HTTP " + r.status);
    const { id, content } = await r.json();
    run.responseIds.push(id);
    run.toolCalls.push(
      ...content
        .filter((c) => c.type === "tool_use")
        .map((c) => ({ id: c.id, name: c.name, input: c.input, response: id })),
    );
    save();
    messages.push({ role: "assistant", content });
    const results = await dispatch(content);
    messages.push({ role: "user", content: results });
    for (const result of results) {
      const call = content.find((x) => x.id === result.tool_use_id);
      if (result.is_error) {
        run.toolErrors.push({
          id: result.tool_use_id,
          tool: call?.name,
          error: JSON.parse(result.content).error,
        });
        save();
        if (call?.name === "place_order" && hando.order)
          throw Error(JSON.parse(result.content).error);
      }
      if (call?.name === "place_order" && !result.is_error) {
        await completePurchase(JSON.parse(result.content));
        return;
      }
    }
  }
  throw Error("Haiku reached its turn limit without a checkout.");
}
function launch(resuming = false) {
  busy = true;
  buy(run.prompt, resuming)
    .catch((e) => {
      run.error = shortError(e);
      stage("Checkout stopped");
    })
    .finally(() => {
      busy = false;
      run.finished = new Date().toISOString();
      save();
    });
}
function publicState() {
  return {
    ready: Boolean(cfg),
    model,
    manifest: cfg && { address: cfg.address, ceilingHandle: cfg.ceilingHandle },
    run: run && {
      ...run,
      events: run.events.map(({ auth, ...event }) => ({
        ...event,
        digest: auth.digest,
        signature: auth.signature,
      })),
    },
  };
}
function respond(res, status, data) {
  res
    .writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
    })
    .end(JSON.stringify(data));
}
const server = httpServer.createServer(async (req, res) => {
  try {
    if (req.headers.host !== host + ":" + port)
      return respond(res, 403, { error: "Loopback host required." });
    const u = new URL(req.url, origin);
    const file = publicFiles.get(u.pathname);
    if (req.method === "GET" && file)
      return res
        .writeHead(200, {
          "content-type": file[1] + "; charset=utf-8",
          "cache-control": "no-store",
        })
        .end(fs.readFileSync(path.join(here, "public", file[0])));
    if (req.method === "GET" && u.pathname === "/api/state")
      return respond(res, 200, publicState());
    if (req.method !== "POST" || u.pathname !== "/api/chat")
      return respond(res, 404, { error: "Unknown route." });
    if (
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json"
    )
      return respond(res, 403, { error: "Use the local chat form." });
    if (!cfg)
      return respond(res, 503, {
        error: "Setup required · configure HANDO_BUYER_MANIFEST first.",
      });
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096)
        return respond(res, 413, { error: "Message too long." });
    }
    const prompt = JSON.parse(body).message;
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 1000)
      return respond(res, 400, {
        error: "Enter a purchasing request of up to 1,000 characters.",
      });
    if (run || busy)
      return respond(res, 409, {
        error: "This mandate already has a chat session.",
      });
    busy = true;
    run = {
      id: randomUUID(),
      chainId: 9800,
      mandate: cfg.address,
      deployment: cfg,
      configuration: cfg.configuration,
      model,
      prompt,
      started: new Date().toISOString(),
      events: [],
      timeline: [],
      toolCalls: [],
      toolErrors: [],
      responseIds: [],
      status: "Contacting Claude Haiku",
    };
    fs.writeFileSync(journal, JSON.stringify(run, null, 2), {
      mode: 0o600,
      flag: "wx",
    });
    respond(res, 202, { started: true });
    launch();
  } catch (e) {
    respond(res, 400, { error: shortError(e) });
  }
});
server.listen(port, host, () => {
  console.log("Hando buyer agent · " + origin);
  if (
    run?.missingOperands &&
    !run.result &&
    !fs.existsSync(journal + ".signing")
  )
    launch(true);
});
