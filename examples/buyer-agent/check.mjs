// Read-only workstation preflight. Addresses come from the public funding record.
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, formatEther, http, parseAbi } from "viem";
import { DIANA } from "@hando/sdk";

const pub = createPublicClient({ transport: http(DIANA.rpcUrl) });
if ((await pub.getChainId()) !== 9800)
  throw Error("Expected the Diana testnet.");
const state = process.env.HANDO_OWNER_STATE;
const local = (file) =>
  fs.existsSync(path.join(state, file))
    ? JSON.parse(fs.readFileSync(path.join(state, file)))
    : {};
const journal = local("owner-journal.json");
const proof = JSON.parse(
  fs.readFileSync("docs/proof/native-spending-rule/setup.json"),
);
const contracts = JSON.parse(
  fs.readFileSync("vendor/fhish/deployments/diana.json"),
);
const height = await pub.getBlockNumber();
const balance = (role) =>
  pub.getBalance({
    address: proof.balances[role].address,
    blockNumber: height,
  });
const [owner, agent, nextSeq] = await Promise.all([
  balance("owner"),
  balance("agent"),
  pub.readContract({
    address: contracts.settlement,
    abi: parseAbi(["function nextSeq() view returns(uint64)"]),
    functionName: "nextSeq",
    blockNumber: height,
  }),
]);
// Fixed maximum fees and goods, in uqor, from configure.mjs, server.mjs and the optional relayer.
// Include retiring one link per mandate so the owner can prepare the next one.
const ownerCaps = {
  deploymentWindow: 30000n,
  creation: 250000n,
  configWindow: 30000n,
  configuration: 240000n,
  registration: 60000n,
  goods: 20n,
  revocation: 60000n,
};
const fullOwner = Object.values(ownerCaps).reduce((x, y) => x + y, 0n);
const remainingOwner = Object.entries(ownerCaps).reduce(
  (x, [key, cap]) => x + (journal[key] ? 0n : cap),
  0n,
);
const fullAgent = 115000n + 30000n + 350000n + 60000n + 190000n;
const uqor = 10n ** 12n;
const chat = local("manifest.json").address;
const started =
  chat && fs.existsSync(path.join(state, "chat", chat.toLowerCase() + ".json"));
const run = started
  ? local(path.join("chat", chat.toLowerCase() + ".json"))
  : null;
const finalized = ["paid", "moved zero"].includes(run?.result?.status);
const inFlight = started && !finalized && !run.error;
const committedOwner =
  started && !journal.revocation ? 60000n + (inFlight ? 20n : 0n) : 0n;
const availableOwner = owner / uqor - committedOwner;
const availableAgent = agent / uqor - (inFlight ? fullAgent : 0n);
const firstOwner = started ? fullOwner : remainingOwner;
let affordable = 0n;
if (availableOwner >= firstOwner && availableAgent >= fullAgent) {
  const moreOwner = (availableOwner - firstOwner) / fullOwner;
  const moreAgent = (availableAgent - fullAgent) / fullAgent;
  affordable = 1n + (moreOwner < moreAgent ? moreOwner : moreAgent);
}
console.log(
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      chainId: 9800,
      block: Number(height),
      walletQor: { owner: formatEther(owner), agent: formatEther(agent) },
      maximumUqor: {
        freshOwner: String(fullOwner),
        nextOwner: String(firstOwner),
        agentIncludingRelay: String(fullAgent),
      },
      additionalFundedRuns: Number(affordable),
      currentPurchaseInFlight: Boolean(inFlight),
      nextSettlementSequence: Number(nextSeq),
      pilotBatch: nextSeq > 1806n ? "posted" : "awaiting operations 1792–1806",
      session: started
        ? "already started"
        : journal.configuration
          ? "owner configured"
          : journal.creation
            ? "deployed, awaiting configuration"
            : "new",
    },
    null,
    2,
  ),
);
