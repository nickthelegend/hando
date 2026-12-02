// place_order's on-chain path: sign the order, open the agent's scoped window, call HandoMandate.accept
// and read the committee's answer to "did zero move?". The same calls as live/checkout.mjs.
import { keccak256, parseAbi, parseEventLogs, stringToHex } from "viem";
import { signed, keyHash } from "./session.mjs";

export const mandateAbi = parseAbi([
  "function agent() view returns(address)",
  "function agentKeyHash() view returns(bytes32)",
  "function supplierKey(address) view returns(bytes32)",
  "function offerDigest((address payee,uint64 price,uint64 expires,bytes32 terms)) view returns(bytes32)",
  "function orderDigest(bytes32 quote) view returns(bytes32)",
  "function accept((address payee,uint64 price,uint64 expires,bytes32 terms),bytes,bytes,bytes,bytes)",
  "event Processed(bytes32 indexed quote,bytes32 encryptedMovement)",
  "event CheckRequested(uint256 indexed id,bytes32 indexed quote,bytes32 zeroCheck)",
  "event OrderChecked(uint256 indexed id,bytes32 indexed quote,bool nothingMoved)",
]);
const pick = (receipt, address, eventName) => parseEventLogs({
  abi: mandateAbi, eventName, strict: true,
  logs: receipt.logs.filter((l) => l.address.toLowerCase() === address.toLowerCase()),
})[0]?.args;

/**
 * @param {object} o
 * @param {{pub:object, wallet:object, account:{address:string}}} o.client viem public + wallet clients for the agent account
 * @param {string} o.mandate HandoMandate (single order) or JudgeDesk (one order per signed terms) address
 * @param {(ctx:{mandate:string, account:string}) => Promise<object>} [o.window] opens the agent's scoped EVM window first (Diana)
 * @param {(call:object) => Promise<string>} [o.send] custom transaction sender; defaults to wallet.writeContract
 * @param {() => Promise<void>} [o.tick] called between receipt polls (a devchain can mine here)
 * @param {(ctx:object) => Promise<void>} [o.relay] delivers the committee callback if no relayer does
 * @param {number} [o.timeoutMs]
 */
export function mandateCheckout({ client, mandate, window, send, native, tick, relay, timeoutMs = 20 * 60_000, pollMs = 3000 }) {
  if (!client?.pub || !client?.account) throw Error("Setup required · mandateCheckout needs the agent's viem clients.");
  const desk = { address: mandate, abi: mandateAbi };
  const read = (functionName, args) => client.pub.readContract({ ...desk, functionName, args });
  return async function checkout({ payee, price, session, agentKeys, item = "one item", sign }) {
    if (!payee) throw Error("Setup required · the market has no payout address for this supplier.");
    const [agent, agentKeyHash, supplierKey] = await Promise.all([read("agent"), read("agentKeyHash"), read("supplierKey", [payee])]);
    if (agent.toLowerCase() !== client.account.address.toLowerCase()) throw Error("This mandate names a different agent account.");
    if (agentKeyHash !== keyHash(agentKeys)) throw Error("This mandate names a different agent ML-DSA-87 key.");
    if (/^0x0+$/.test(supplierKey)) throw Error("This supplier is not on the mandate's public roster.");
    const offer = {
      payee, price: BigInt(price),
      expires: (await client.pub.getBlock()).timestamp + 600n,
      terms: keccak256(stringToHex(session.id + "|" + item)),
    };
    const quote = await read("offerDigest", [offer]);
    const supplier = await sign(quote);
    const buyer = signed(agentKeys, await read("orderDigest", [quote]));
    const call = { ...desk, functionName: "accept",
      args: [offer, supplier.publicKey, supplier.signature, buyer.publicKey, buyer.signature] };
    const reservation = native ? await (await import("./native.mjs")).reserveNativePurchase({
      pub: client.pub, mandate, offer, quote, native,
    }) : null;
    const scope = window ? await window({ mandate, account: client.account.address }) : null;
    const hash = send ? await send(call) : await client.wallet.writeContract({ ...call, account: client.account });
    const receipt = await client.pub.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (receipt.status !== "success") throw Error("The order transaction reverted: " + hash);
    const processed = pick(receipt, mandate, "Processed");
    if (processed?.quote !== quote) throw Error("The order receipt has no Processed event for this quote.");
    const result = { ...reservation, order: hash, block: Number(receipt.blockNumber), quote, encryptedMovement: processed.encryptedMovement,
      ...(scope && { window: scope.hash ?? scope }) };
    const check = pick(receipt, mandate, "CheckRequested");
    // A plain HandoMandate keeps the movement private to the owner; only it can decrypt the result.
    if (!check) return { status: "submitted", ...result, note: "Only the owner can decrypt this mandate's movement." };
    const deadline = Date.now() + timeoutMs;
    let relayed = false;
    while (Date.now() < deadline) {
      const [checked] = await client.pub.getLogs({ ...desk, event: mandateAbi.find((e) => e.name === "OrderChecked"),
        args: { id: check.id, quote }, fromBlock: receipt.blockNumber });
      if (checked) return { status: checked.args.nothingMoved ? "moved zero" : "paid", ...result,
        committeeReceipt: checked.transactionHash, committeeBlock: Number(checked.blockNumber) };
      if (relay && !relayed) relayed = Boolean(await relay({ id: check.id, handle: check.zeroCheck, quote }).catch(() => false));
      await tick?.();
      await new Promise((r) => setTimeout(r, pollMs));
    }
    return { status: "receipt pending", ...result, zeroCheck: check.zeroCheck,
      note: "The order is on chain; the committee receipt had not arrived when the timeout expired." };
  };
}

// Diana: open a one-transaction, 120-block window scoped to the mandate, signed with the agent's hybrid key.
export function dianaWindow({ evmKeyFile, pqSeedFile, blocks = 120, maxFeeUqor }) {
  return async ({ mandate, account }) => {
    const { openWindow } = await import("../../../scripts/window.mjs");
    return openWindow({ evmKeyFile, pqSeedFile }, account, [mandate], 1, blocks, maxFeeUqor);
  };
}

// Owner-side contract creation cannot name a mandate that does not yet exist.
export async function dianaCreationWindow({account, evmKeyFile, pqSeedFile, blocks = 200, maxFeeUqor}) {
  const {openWindow} = await import("../../../scripts/window.mjs");
  return openWindow({evmKeyFile, pqSeedFile}, account, [], 1, blocks, maxFeeUqor);
}

// Diana's fee-capped legacy sender (same as the hosted desk).
export function dianaSender(client, maxFeeWei) {
  return async (call) => {
    const { sendEvm } = await import("../../../scripts/diana-session.mjs");
    return sendEvm(client, call, maxFeeWei);
  };
}
