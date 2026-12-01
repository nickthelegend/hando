// Start a new OS process without inheriting owner credentials, NODE_OPTIONS or the host's filesystem grants.
import { fork } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
function buyerPermissions(modelKeyFile) {
  const readable = [
    "agent/bargain.mjs",
    "agent/buyer-worker.mjs",
    "package.json",
  ].map(
    (file) => path.join(root, file),
  );
  if (modelKeyFile) readable.push(modelKeyFile);
  const permissions = [
    process.allowedNodeEnvironmentFlags.has("--permission")
      ? "--permission"
      : "--experimental-permission",
    ...readable.map((f) => "--allow-fs-read=" + f),
  ];
  if (modelKeyFile && process.allowedNodeEnvironmentFlags.has("--allow-net")) {
    permissions.push("--allow-net");
  }
  return permissions;
}

export function buyerProcessOptions(noLLM) {
  const modelKeyFile = noLLM ? undefined : path.resolve(
    process.env.BB_ANTHROPIC_FILE ||
      path.join(os.homedir(), ".config/grokbot/anthropic.env"),
  );
  return {
    env: modelKeyFile ? { BB_ANTHROPIC_FILE: modelKeyFile } : {},
    execArgv: buyerPermissions(modelKeyFile),
  };
}

export function runBuyer(
  { market = "paper", noLLM = false, note, observe },
  record,
) {
  const worker = fork(new URL("./buyer-worker.mjs", import.meta.url), [], {
    ...buyerProcessOptions(noLLM),
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => worker.kill(), 16 * 60_000);
    let selected, failure;
    worker.on("message", (msg) => {
      try {
        if (msg.event) record(...msg.event);
        else if (msg.observation) observe(...msg.observation);
        else if (msg.error) failure = Error(msg.error);
        else selected = msg.selected;
      } catch (error) {
        failure = error;
        worker.kill();
      }
    });
    worker.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    worker.once("close", (code) => {
      clearTimeout(timeout);
      if (failure || code !== 0 || !selected) {
        return reject(
          failure || Error("Buyer process exited before selecting a quote"),
        );
      }
      resolve(selected);
    });
    const publicNote = note &&
      { field: note.field, round: note.round, text: note.text };
    worker.send({ market, noLLM, note: publicNote, audit: Boolean(observe) });
  });
}
