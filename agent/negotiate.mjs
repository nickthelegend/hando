import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  existsSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { mldsa87 } from "@qorechain/pqc";
import { hexToBytes, keccak256, stringToHex, toHex } from "viem";

import { runBuyer } from "./isolated.mjs";
import { names, model } from "./bargain.mjs";
export { names, model };
export const keypair = () => mldsa87.keygen();
export function signed(keys, digest) {
  const signature = mldsa87.sign(keys.secretKey, hexToBytes(digest));
  if (!mldsa87.verify(keys.publicKey, hexToBytes(digest), signature))
    throw Error("Signature verification failed");
  return {
    publicKey: toHex(keys.publicKey),
    digest,
    signature: toHex(signature),
  };
}
export function ledger(mode, id = randomUUID(), dir = "docs/runs") {
  mkdirSync(dir, { recursive: true });
  const file = dir + "/" + id + ".json";
  const data = existsSync(file)
    ? JSON.parse(readFileSync(file))
    : {
        id,
        mode,
        model,
        started: new Date().toISOString(),
        events: [],
        status: "Negotiating",
      };
  function save() {
    writeFileSync(file + ".tmp", JSON.stringify(data, null, 2) + "\n");
    renameSync(file + ".tmp", file);
  }
  function add(event) {
    data.events.push(event);
    save();
    console.log("Hando", event.kind, event.actor, event.text);
  }
  save();
  return { data, add, save };
}

// Each entry is bound to a session and its position before the signing host journals it.
function signedRecorder(log, buyer, sellers) {
  return (kind, actor, text, extra) => {
    const keys = kind === "offer" ? sellers[names.indexOf(actor)] : buyer;
    const body = JSON.stringify([log.data.id, log.data.events.length, kind, actor, text, extra]);
    log.add({ kind, actor, text, ...extra, auth: signed(keys, keccak256(stringToHex(body))) });
  };
}

export async function negotiate(log, buyer = keypair(), sellers = names.map(keypair), options = {}) {
  log.data.model = options.noLLM ? "Local price comparison" : model;
  log.save();
  const selected = await runBuyer(options, signedRecorder(log, buyer, sellers));
  log.data.status = "Quote selected";
  log.save();
  return selected;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await runCli(process.argv.slice(2));
}

export async function runCli(args) {
  if (args.includes("--help") || args.includes("-h")) {
    console.log("Usage: hando [--no-llm]\nNegotiate one order and save its signed transcript. --no-llm uses the local buyer.");
    return;
  }
  if (args.some((arg) => arg !== "--no-llm")) {
    console.error("Unknown option. Run hando --help for usage.");
    process.exitCode = 2;
    return;
  }
  const log = ledger("Negotiation only");
  try {
    await negotiate(log, undefined, undefined, {
      noLLM: args.includes("--no-llm"),
    });
  } catch (e) {
    log.data.status = "Setup required";
    log.data.error = e.message;
    log.save();
    console.error(e.message);
    process.exitCode = 1;
  }
}
