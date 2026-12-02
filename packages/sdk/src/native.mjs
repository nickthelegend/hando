// Diana's linked-key lane spends from the canonical account. The relayer pays gas.
import { bech32ToHex, evmToQor, evmAuthSignBytesV2, executeEvmMsg, fetchAuthNonce,
  linkAuthenticatorMsgs, assertAuthenticatorExecutionsSucceeded } from "@qorechain/sdk";
import { TxMsgData } from "cosmjs-types/cosmos/base/abci/v1beta1/abci";
import { DIANA } from "./owner.mjs";
import { toHex, encodeFunctionData, getAddress, hexToBytes, parseAbi, toFunctionSelector } from "viem";

export const DIANA_REST = "https://api-testnet.qore.host";
const chainId = "qorechain-diana";
const nativeAbi = parseAbi([
  "function token() view returns(address)",
  "function unit() view returns(uint256)",
  "function owner() view returns(address)",
  "function reservedBacking(bytes32) view returns(uint256)",
  "function reserve((address payee,uint64 price,uint64 expires,bytes32 terms) offer) payable",
]);
const reserve = toFunctionSelector("reserve((address,uint64,uint64,bytes32))");

function assertPlainReservation(mandate, data) {
  if (getAddress(mandate).toLowerCase() === DIANA.executor || typeof data !== "string" ||
      data.length !== 10 + 4 * 64 || data.slice(0, 10).toLowerCase() !== reserve)
    throw Error("Hando native execution only supports plain QOR reserve(Offer). Use an indexed EVM transaction for FHE.");
}

/** Builds a rule and link for a dedicated canonical owner. Both messages must be owner-signed together. */
export async function nativeCapMessages({ owner, mandate, dailyUqor, perOrderUqor, expiryUnix, proof, replaceInactiveRule = false }) {
  const address = evmToQor(getAddress(owner));
  const daily = BigInt(dailyUqor), perOrder = BigInt(perOrderUqor);
  if (perOrder <= 0n || daily < perOrder || daily > (1n << 63n) - 1n) throw Error("Invalid uqor spending limits.");
  if (!Number.isSafeInteger(expiryUnix) || expiryUnix <= Date.now() / 1000) throw Error("Authenticator expiry must be in the future.");
  const config = await fetch(DIANA_REST + "/qorechain/abstractaccount/v1/config").then(r => r.json());
  if (!config.config?.enabled) throw Error("Diana abstractaccount is disabled or unavailable.");
  const response = await fetch(DIANA_REST + "/qorechain/abstractaccount/v1/accounts/" + address);
  const current = await response.json();
  if (response.ok) {
    if (current.account?.owner !== address || (!replaceInactiveRule && Number(current.account.spending_rules_count)) ||
        Number(current.account.authenticators_count) || Number(current.account.session_keys_count))
      throw Error("Use a dedicated account with no active linked keys. Replacing its inactive rule requires explicit owner opt-in.");
  } else if (response.status !== 404 || current.code !== 5) throw Error("Cannot read Diana abstract account.");
  const messages = linkAuthenticatorMsgs({ ...proof, chainId, owner: address, permissions: ["evm"],
    label: "Hando purchasing agent", expiryUnix,
    spendingRule: { id: "hando-purchases", enabled: true, allowedDenoms: ["uqor"],
      perTxLimit: perOrder, dailyLimit: daily, allowedEvmCalls: [getAddress(mandate).toLowerCase() + "/" + reserve] } });
  return messages;
}

export function nativeExecutionOutcome(raw) {
  const tx = raw.tx_response;
  if (Number(tx.code)) throw Error(tx.txhash + " · " + tx.codespace + "/" + tx.code + " · " + tx.raw_log);
  const msgResponses = TxMsgData.decode(Buffer.from(tx.data, "hex")).msgResponses;
  const results = assertAuthenticatorExecutionsSucceeded({ events: tx.events, msgResponses, transactionHash: tx.txhash });
  if (results.length !== 1 || results[0].lane !== "evm") throw Error("Missing MsgExecuteEVM response in " + tx.txhash);
  return results[0];
}

export async function signNativePurchase({ owner, mandate, data, value, relayer, authenticator, gasLimit = 120_000 }) {
  assertPlainReservation(mandate, data);
  const account = evmToQor(getAddress(owner));
  const pubkey = hexToBytes(authenticator.address);
  const { nonce } = await fetchAuthNonce({ rest: DIANA_REST, address: account, pubkey });
  const input = { account, pubkey, to: getAddress(mandate).toLowerCase(), value: String(value), data: hexToBytes(data), nonce, gasLimit };
  const digest = evmAuthSignBytesV2({ chainId, ...input });
  const signature = await authenticator.signMessage({ message: { raw: digest } });
  return executeEvmMsg({ ...input, scheme: "secp256k1", relayer, signature: hexToBytes(signature) });
}

export async function reserveNativePurchase({ pub, mandate, offer, quote, native }) {
  if (await pub.getChainId() !== 9800) throw Error("Native spending requires Diana chain 9800.");
  const read = (address, functionName, args, blockNumber) => pub.readContract({ address, abi: nativeAbi, functionName, args, blockNumber });
  const owner = await read(mandate, "owner");
  const token = await read(mandate, "token");
  const unit = await read(token, "unit");
  const data = encodeFunctionData({ abi: nativeAbi, functionName: "reserve", args: [offer] });
  const value = offer.price * unit;
  const message = await signNativePurchase({ ...native, owner, mandate, data, value });
  const hash = await native.submit(message);
  if (!/^[a-f0-9]{64}$/i.test(hash)) throw Error("Expected a committed Cosmos transaction hash.");
  const res = await fetch(DIANA_REST + "/cosmos/tx/v1beta1/txs/" + hash);
  if (!res.ok) throw Error("Diana has not indexed " + hash);
  const raw = await res.json();
  const [actual] = raw.tx.body.messages;
  if (raw.tx.body.messages.length !== 1 || actual["@type"] !== message.typeUrl ||
      getAddress(bech32ToHex(actual.account)) !== getAddress(owner) ||
      getAddress(actual.to) !== getAddress(mandate) || BigInt(actual.value) !== value ||
      Buffer.from(actual.data, "base64").toString("hex") !== data.slice(2) ||
      !Buffer.from(actual.signature, "base64").equals(Buffer.from(message.value.signature)))
    throw Error("The indexed authorization differs from this signed purchase.");
  nativeExecutionOutcome(raw);
  const blockNumber = BigInt(raw.tx_response.height);
  const backing = await read(mandate, "reservedBacking", [quote], blockNumber);
  if (backing !== value) throw Error("Diana did not reserve the signed quote in " + hash);
  return { authorization: hash, authorizationBlock: Number(blockNumber), backingWei: String(value) };
}

// Operator adapter for a hybrid-signed Diana envelope. Keeps key files out of agent tools.
export function dianaNativeBroadcast({ evmKeyFile, pqSeedFile, maxFeeUqor = 100_000n }) {
  return async messages => {
    for (const msg of messages) {
      if (msg.typeUrl.endsWith(".MsgExecuteEVM")) assertPlainReservation(msg.value.to, toHex(msg.value.data));
    }
    const [{ readFileSync }, { signerFor, sendNative }, { qorechainRegistry }] = await Promise.all([
      import("node:fs"), import("../../../scripts/window.mjs"), import("@qorechain/sdk"),
    ]);
    const signer = signerFor(readFileSync(evmKeyFile, "utf8").trim(), pqSeedFile);
    const registry = qorechainRegistry();
    const packed = messages.map(m => ({ typeUrl: m.typeUrl, value: registry.encode(m) }));
    // A denied dispatch still needs enough outer gas to provision the *signed* inner limit.
    const gasFloor = messages.reduce((sum,m) => sum + (m.typeUrl.endsWith(".MsgExecuteEVM") ? BigInt(m.value.gasLimit) : 0n), 0n);
    const receipt = await sendNative(signer, packed, "hybrid", maxFeeUqor,
      { simulationGas: maxFeeUqor * 10n, minimumGas: gasFloor ? gasFloor + 300_000n : 0n });
    return receipt.hash;
  };
}
