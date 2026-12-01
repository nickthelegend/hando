import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { encodeDeployData, encodeFunctionData } from "viem";
import { mldsa87 } from "@qorechain/pqc";
import { writeContract } from "@qorechain/evm";

export function persistentKey(file) {
  if (!fs.existsSync(file))
    fs.writeFileSync(file, randomBytes(32).toString("hex"), {
      mode: 0o600,
      flag: "wx",
    });
  return mldsa87.keygen(
    Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex"),
  );
}

// The journal records each submitted hash before waiting for its receipt.
export function checkoutJournal(file) {
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
  function save() {
    fs.writeFileSync(file + ".tmp", JSON.stringify(state, null, 2));
    fs.renameSync(file + ".tmp", file);
  }
  async function once(name, fn) {
    if (state[name] === undefined) {
      state[name] = await fn();
      save();
    }
    return state[name];
  }
  return { state, once };
}
export async function sendEvm(client, call, maxFeeWei) {
  const { pub, account, wallet } = client;
  const creation = Boolean(call.bytecode);
  const data = creation ? encodeDeployData(call) : encodeFunctionData(call);
  const gasPrice = await pub.getGasPrice();
  if (gasPrice > 150000000000n)
    throw Error("Diana gas quote exceeds the run cap");
  const estimate = await pub.estimateGas({
    account,
    to: call.address,
    data,
    gasPrice,
    value: call.value ?? 0n,
  });
  const tx = {
    ...call,
    gasPrice,
    gas: (estimate * 115n) / 100n + 5000n,
    type: "legacy",
  };
  if (maxFeeWei != null && tx.gas * gasPrice > maxFeeWei) throw Error("EVM fee exceeds reservation");
  return creation ? wallet.deployContract(tx) : writeContract(wallet, tx);
}
