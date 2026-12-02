// Optional signing-host companion. Reads public app status, verifies the committee's
// signed responses with the existing JudgeDesk relayer and pays the oracle fee.
import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { abi, clients, loadDeployment } from "@fhish/node/src/lib.mjs";
import { relayCheck } from "../live/relay.mjs";

const nodeUrls = process.env.HANDO_QUORUM_URLS?.split(",");
if (nodeUrls?.length !== 3)
  throw Error(
    "Set HANDO_QUORUM_URLS to the three reachable committee endpoints.",
  );
const manifest = JSON.parse(fs.readFileSync(process.env.HANDO_BUYER_MANIFEST));
const dir = process.env.HANDO_BUYER_STATE;
const session = path.join(dir, manifest.address.toLowerCase() + ".json");
const journal = path.join(dir, manifest.address.toLowerCase() + ".relay.json");
const dep = loadDeployment("diana");
const files = {
  evmKeyFile: process.env.HANDO_AGENT_KEY_FILE,
  pqSeedFile: process.env.HANDO_AGENT_PQ_SEED_FILE,
};
const client = clients(
  "diana",
  fs.readFileSync(files.evmKeyFile, "utf8").trim(),
);
if ((await client.pub.getChainId()) !== 9800)
  throw Error("Expected the Diana testnet.");
const end = Date.now() + 60 * 60_000;
while (Date.now() < end) {
  if (!fs.existsSync(session)) {
    await delay(2000);
    continue;
  }
  const run = JSON.parse(fs.readFileSync(session));
  if (run.finished && !run.check) break;
  if (!run.check) {
    await delay(2000);
    continue;
  }
  const data = fs.existsSync(journal)
    ? JSON.parse(fs.readFileSync(journal))
    : {
        deployment: { address: manifest.address },
        receipt: { check: run.check },
      };
  if (data.relay?.attempted) break;
  const url =
    "https://fhish-api.201-18-198-162.sslip.io/handle/" + run.check.handle;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
  }).catch(() => null);
  if (response?.ok) {
    const info = await response.json();
    if (
      info.batchId !== undefined &&
      (await client.pub.readContract({
        address: dep.settlement,
        abi: abi("FhishSettlement"),
        functionName: "verifyResult",
        args: [
          BigInt(info.batchId),
          BigInt(info.seq),
          run.check.handle,
          info.postedDigest,
          info.proof,
        ],
      }))
    ) {
      const log = {
        data,
        save() {
          fs.writeFileSync(journal + ".tmp", JSON.stringify(data, null, 2));
          fs.renameSync(journal + ".tmp", journal);
        },
      };
      await relayCheck(log, dep, { client, files, nodeUrls }, info);
      if (data.relay?.tx) {
        console.log("Diana committee callback submitted", data.relay.tx);
        break;
      }
    }
  }
  await delay(4000);
}
