// Hybrid Cosmos SIGN_MODE_DIRECT, using the same QoreSign library as Fhish.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { createHash } from "node:crypto";
import {
  addressFromPublicKey,
  classicalKeyFromPrivate,
  encodeAny,
  fromHex,
  pqKeyFromSeed,
  signHybrid,
} from "@qorechain/qoresign";
import { broadcastTx, simulateTx } from "@qorechain/qoresign/network";

const rest = "https://api-testnet.qore.host";
const chainId = "qorechain-diana";
async function get(route) {
  const r = await fetch(rest + route, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error("Native REST returned HTTP " + r.status);
  return r.json();
}

// Only unsigned varints and length-delimited fields occur in these four protobuf messages.
function varint(value) {
  let n = BigInt(value);
  assert(n >= 0n);
  const bytes = [];
  while (n > 127n) {
    bytes.push(Number(n & 127n) | 128);
    n >>= 7n;
  }
  bytes.push(Number(n));
  return Buffer.from(bytes);
}
export function field(number, value) {
  if (typeof value === "bigint")
    return Buffer.concat([varint(number * 8), varint(value)]);
  const bytes = Buffer.from(value);
  return Buffer.concat([varint(number * 8 + 2), varint(bytes.length), bytes]);
}
export const message = (...parts) => Buffer.concat(parts);
const keyBytes = (file) =>
  fromHex(readFileSync(file, "utf8").trim().replace(/^0x/, ""));

export function signerFor(evmKey, seedFile) {
  const classical = classicalKeyFromPrivate(fromHex(evmKey), "eth_secp256k1");
  const pq = pqKeyFromSeed(keyBytes(seedFile));
  return {
    classical,
    pq,
    sender: addressFromPublicKey(classical.publicKey, classical.type),
  };
}
export async function sendNative(
  { classical, pq, sender },
  messages,
  mode = "hybrid",
  maxFeeUqor,
  { simulationGas = 850000n, fixedGas, minimumGas = 0n, acceptFailedReceipt = false, onBroadcast, memo } = {},
) {
  const { account } = await get(
    "/cosmos/auth/v1beta1/accounts/" + sender.bech32,
  );
  const native = account.base_account ?? account;
  const bodyBytes = message(...messages.map((m) => field(1, encodeAny(m))), ...(memo ? [field(2, memo)] : []));
  const pubKey = encodeAny({
    typeUrl: "/cosmos.evm.crypto.v1.ethsecp256k1.PubKey",
    value: field(1, classical.publicKey),
  });
  const sequence = BigInt(native.sequence);
  const signer = message(
    field(1, pubKey),
    field(2, field(1, field(1, 1n))),
    ...(sequence ? [field(3, sequence)] : []),
  );
  function sign(gas) {
    const coin = message(field(1, "uqor"), field(2, String((gas + 9n) / 10n)));
    const fee = message(field(1, coin), field(2, gas));
    return signHybrid({
      chainId,
      mode,
      classicalKey: classical,
      pqKey: pq,
      bodyBytes,
      authInfoBytes: message(field(1, signer), field(2, fee)),
      accountNumber: BigInt(native.account_number),
      signBytesVersion: "v2",
    }).txBytes;
  }
  let gas = fixedGas;
  if (gas === undefined) {
    const sim = await simulateTx({ rest, txBytes: sign(simulationGas), exactSimulation: true });
    assert(sim.gasUsed > 0n);
    gas = (sim.gasUsed * 110n + 99n) / 100n + 5000n;
    if (gas < minimumGas) gas = minimumGas;
  } else if (maxFeeUqor == null) throw Error("An explicit gas limit needs a fee cap.");
  const feeUqor = (gas + 9n) / 10n;
  if (maxFeeUqor != null && feeUqor > BigInt(maxFeeUqor)) throw Error("Native fee exceeds reservation");
  const txBytes = sign(gas);
  const hash = createHash("sha256").update(txBytes).digest("hex").toUpperCase();
  const sent = await broadcastTx({ rest, txBytes });
  assert.equal(sent.code, 0, "Diana CheckTx " + sent.code + ": " + sent.log);
  assert.equal(sent.txhash, hash);
  await onBroadcast?.(hash);
  for (let i = 0; i < 65; i++) {
    const tx = await get("/cosmos/tx/v1beta1/txs/" + hash).catch(() => null);
    if (!tx) {
      await wait(2000);
      continue;
    }
    const receipt = tx.tx_response;
    if (Number(receipt.code) && acceptFailedReceipt) return { hash, block: Number(receipt.height),
      code: receipt.code, codespace: receipt.codespace, reason: receipt.raw_log, feeUqor: String(feeUqor) };
    assert.equal(Number(receipt.code), 0, receipt.raw_log);
    if (mode === "hybrid")
      assert(
        receipt.events.some(
          (e) =>
            e.type === "pqc_hybrid_verify" &&
            e.attributes.some(
              (a) => a.key === "status" && a.value === "verified",
            ),
        ),
      );
    return { hash, block: Number(receipt.height), feeUqor: String(feeUqor), gasUsed: receipt.gas_used };
  }
  throw Error("Timed out waiting for native receipt " + hash);
}

export async function openWindow(role, address, targets, count, blocks, maxFeeUqor) {
  const signer = signerFor(
    readFileSync(role.evmKeyFile, "utf8").trim(),
    role.pqSeedFile,
  );
  assert.equal(signer.sender.hex.toLowerCase(), address.toLowerCase());
  const window = message(
    field(1, signer.sender.bech32),
    field(2, BigInt(blocks)),
    field(3, BigInt(count)),
    field(4, "1000000"),
    ...targets.map((t) => field(6, t)),
  );
  const receipt = await sendNative(signer, [
    { typeUrl: "/qorechain.pqc.v1.MsgOpenEVMWindow", value: window },
  ], "hybrid", maxFeeUqor);
  const state = await get(
    "/qorechain/pqc/v1/evm_window/" + signer.sender.bech32,
  );
  assert(
    state.live &&
      Number(state.max_txs) === count &&
      BigInt(state.max_value) === 1000000n,
  );
  assert.equal(
    Number(state.expiry_height) - Number(state.opened_height),
    blocks,
  );
  assert.deepEqual(
    (state.allowed_targets ?? []).map((t) => t.toLowerCase()).sort(),
    targets.map((t) => t.toLowerCase()).sort(),
  );
  return { ...receipt, state };
}
