// Build tools from environment variables (used by hando-mcp). Keys are read from files, never from argv.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mldsa87 } from "@qorechain/pqc";
import { handoTools } from "./tools.mjs";
import { demoMarket } from "./market.mjs";
import { mandateCheckout, dianaWindow, dianaSender } from "./checkout.mjs";

const seed = (file) => mldsa87.keygen(Buffer.from(readFileSync(file, "utf8").trim().replace(/^0x/, ""), "hex"));
const required = (name) => process.env[name] || (() => { throw Error("Setup required · set " + name); })();

export function toolsFromEnv(env = process.env) {
  const scenario = env.HANDO_SCENARIO || "standard";
  if (!env.HANDO_MANDATE) return handoTools({ market: demoMarket({ scenario }), agentName: "MCP agent" });
  const rpcUrl = env.HANDO_RPC || "https://evm-testnet.qore.host";
  const evmKeyFile = required("HANDO_AGENT_KEY_FILE"), pqSeedFile = required("HANDO_AGENT_PQ_SEED_FILE");
  const payees = required("HANDO_PAYEES").split(",").map((x) => x.trim());
  const keys = required("HANDO_SUPPLIER_SEED_FILES").split(",").map((f) => seed(f.trim()));
  const account = privateKeyToAccount(readFileSync(evmKeyFile, "utf8").trim());
  const chain = defineChain({ id: Number(env.HANDO_CHAIN_ID || 9800), name: "QoreChain", nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
  const client = { account, pub: createPublicClient({ chain, transport: http(rpcUrl) }), wallet: createWalletClient({ chain, account, transport: http(rpcUrl) }) };
  const diana = chain.id === 9800;
  return handoTools({
    market: demoMarket({ scenario, payees, keys }),
    agentKeys: seed(pqSeedFile),
    agentName: "MCP agent",
    checkout: mandateCheckout({ client, mandate: env.HANDO_MANDATE,
      ...(diana && { window: dianaWindow({ evmKeyFile, pqSeedFile }), send: dianaSender(client) }) }),
  });
}
