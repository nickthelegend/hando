import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { generatePrivateKey } from "viem/accounts";
import { keccak256, toHex } from "viem";
import { pathToFileURL } from "node:url";
import { buildRegisterPqKeyMessage } from "@qorechain/qoresign";
import { fetchPqKeyStatus } from "@qorechain/qoresign/network";
import { persistentKey } from "../scripts/diana-session.mjs";
import { signerFor, sendNative } from "../scripts/window.mjs";

export const stateDir = process.env.BB_STATE || ".diana/hosted";
export const filesFor = (name) => ({
  evmKeyFile: path.join(stateDir, name + ".evm"),
  pqSeedFile: path.join(stateDir, name + ".pq"),
});
export const role = filesFor("agent");
export function identity(create = false, role = filesFor("agent")) {
  if (create) {
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    for (const [file, generate] of [
      [role.evmKeyFile, generatePrivateKey],
      [role.pqSeedFile, () => randomBytes(32).toString("hex")],
    ]) {
      if (!fs.existsSync(file))
        fs.writeFileSync(file, generate(), { flag: "wx", mode: 0o600 });
    }
  }
  const key = fs.readFileSync(role.evmKeyFile, "utf8").trim();
  const signer = signerFor(key, role.pqSeedFile);
  const buyer = persistentKey(role.pqSeedFile);
  const sellers = Array.from({ length: 3 }, (_, i) => {
    const file = path.join(stateDir, "mill-" + i + ".pq");
    if (!create) fs.accessSync(file);
    return persistentKey(file);
  });
  const hash = (k) => keccak256(toHex(k.publicKey));
  return {
    key,
    buyer,
    sellers,
    signer,
    public: {
      agent: signer.sender,
      keyHash: hash(buyer),
      suppliers: sellers.map(hash),
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const id = identity(
    process.argv[2] === "init",
    filesFor(process.argv[3] === "receipt" ? "receipt" : "agent"),
  );
  if (process.argv[2] === "register") {
    const status = () =>
      fetchPqKeyStatus({
        rest: "https://api-testnet.qore.host",
        address: id.signer.sender.bech32,
      });
    if (!(await status()).registered) {
      const { classical, pq, sender } = id.signer;
      const msg = buildRegisterPqKeyMessage({
        chainId: "qorechain-diana",
        account: sender.bech32,
        pqKey: pq,
        classicalPublicKey: classical.publicKey,
      });
      console.log(await sendNative(id.signer, [msg], "classicalOnly"));
    }
    if (!(await status()).possessionProven)
      throw Error("Agent registration incomplete");
  }
  console.log(JSON.stringify(id.public));
}
