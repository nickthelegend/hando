import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QoreChainProvider, useAccount, useConnect } from "@qorechain/react";
import { discoverQorexEip1193, getQorexNative } from "@qorechain/qorex-types";
import { toQorAddress } from "@qorechain/evm/window";
import { keccak256 } from "viem";
import { network, publicKeyHash, schema, sealMessage, verifyOwnerLimit } from "../../scripts/kits/owner-limit.mjs";

async function checkAccount(provider, expected) {
  const [active] = await provider.request({ method: "eth_accounts" });
  if (Number(await provider.request({ method: "eth_chainId" })) !== 9800)
    throw Error("Select Diana testnet in QoreX, then try again.");
  if (!active || toQorAddress(active) !== expected) throw Error("The QoreX account changed. Reconnect your wallet.");
}

function takeCeiling(input) {
  if (!/^(0|[1-9][0-9]{0,19})$/.test(input.value) || BigInt(input.value) >= 2n ** 64n)
    throw Error("Enter a whole number from 0 through 18446744073709551615.");
  const value = BigInt(input.value);
  input.value = "";
  return value;
}

function Owner() {
  const { connect, disconnect } = useConnect();
  const { addresses } = useAccount();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [download, setDownload] = useState("");
  const [transaction, setTransaction] = useState(null);
  const [submitted, setSubmitted] = useState("");
  const provider = useRef();
  useEffect(() => () => { if (download) URL.revokeObjectURL(download); }, [download]);

  async function act(fn) {
    setBusy(true);
    try { await fn(); }
    catch (error) { setStatus(error.shortMessage || error.message || "QoreX declined the request."); }
    finally { setBusy(false); }
  }
  async function attach() {
    setTransaction(null);
    setStatus("Waiting for QoreX…");
    const evm = await discoverQorexEip1193() || window.qorex?.evm;
    if (!evm || !getQorexNative()) throw Error("Setup required · Open Hando in QoreX or install its browser extension, then select Diana testnet.");
    if (Number(await evm.request({ method: "eth_chainId" })) !== 9800)
      throw Error("Select Diana testnet in QoreX, then reconnect.");
    provider.current = evm;
    await connect({ kind: "evm", provider: evm });
    setStatus("");
  }
  async function seal(input) {
    setDownload(""); setTransaction(null); setSubmitted("");
    const owner = toQorAddress(addresses.evm);
    const native = getQorexNative();
    if (!native?.capabilities?.includes("signArbitrary"))
      throw Error("Setup required · Update QoreX to a version with hybrid message signing.");
    await checkAccount(provider.current, owner);
    await native.enable(network);
    if ((await native.getKey(network)).bech32Address !== owner) throw Error("Select the same account on both QoreX lanes.");
    const value = takeCeiling(input);
    setStatus("Encrypting on this device…");
    const response = await fetch("/owner/public-key", { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error("The Diana encryption key is unavailable.");
    const key = new Uint8Array(await response.arrayBuffer());
    if (keccak256(key) !== publicKeyHash) throw Error("The Diana encryption key differs from Hando’s release.");
    const { encrypt } = await import("../../vendor/fhish/packages/sdk/src/browser.js");
    const list = await encrypt(key, value);
    await checkAccount(provider.current, owner);
    setStatus("Review the encrypted limit fingerprint in QoreX.");
    const signature = await native.signArbitrary(network, owner, sealMessage(addresses.evm, list));
    const sealed = { schema, network, owner, publicKeyHash, list, signature };
    await verifyOwnerLimit(sealed, addresses.evm);
    await checkAccount(provider.current, owner);
    setDownload(URL.createObjectURL(new Blob([JSON.stringify(sealed) + "\n"], { type: "application/json" })));
    setStatus("Limit sealed. Diana’s registered key verified the owner signature. Save the signed file for your operator.");
  }
  async function prepare(form) {
    setTransaction(null);
    setSubmitted("");
    const fields = form.elements;
    const mandate = fields.mandate.value.trim();
    const ceiling = takeCeiling(fields.configureCeiling);
    const members = ["folio", "ochre", "margin"].map(name => fields[name].checked);
    const address = addresses.evm;
    if (address) await checkAccount(provider.current, toQorAddress(address));
    setStatus("Checking your mandate and proving the encrypted inputs…");
    const { prepareMandate } = await import("./mandate.js");
    const tx = await prepareMandate(mandate, ceiling, members, address);
    if (address) await checkAccount(provider.current, toQorAddress(address));
    setTransaction(tx);
    setStatus("Diana accepted the configuration in simulation. Review and sign to apply it.");
  }
  async function submit() {
    await checkAccount(provider.current, toQorAddress(transaction.from));
    const request = { ...transaction, chainId: "0x" + transaction.chainId.toString(16) };
    const hash = await provider.current.request({ method: "eth_sendTransaction", params: [request] });
    setSubmitted(hash);
    setStatus("Submitted " + hash + ". Waiting for Diana…");
    const { pub } = await import("./mandate.js");
    const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120000 });
    setStatus(receipt.status === "success" ? "Your mandate is configured on Diana at block " + receipt.blockNumber + "." : "Diana reverted the configuration.");
  }
  return <>
    {addresses.evm ? <>
      <p>Connected owner · {addresses.evm}</p>
      <form onSubmit={event => { event.preventDefault(); const input = event.currentTarget.elements.ceiling; void act(() => seal(input)); }}>
        <label>Spending limit in paper units<input type="password" name="ceiling" inputMode="numeric" maxLength="20" autoComplete="off" required disabled={busy} /></label>
        <button className="pill-btn" disabled={busy}>Seal and sign limit</button>
      </form>
      <button className="pill-btn" disabled={busy} onClick={() => { setDownload(""); setTransaction(null); setSubmitted(""); setStatus(""); disconnect(); }}>Disconnect</button>
    </> : <button className="pill-btn" disabled={busy} onClick={() => act(attach)}>Connect QoreX</button>}
    <p role="status">{status}</p>
    {download && <a href={download} download="hando-owner-limit.json">Download signed, encrypted limit</a>}
    <details><summary>{addresses.evm ? "Configure an existing mandate" : "Download the unsigned configure transaction"}</summary>
      <p>Enter your unconfigured Diana HandoMandate and the ceiling to apply. Your browser reads the owner address from Diana and encrypts the ceiling and supplier choices on this device.</p>
      <form onChange={() => setTransaction(null)} onSubmit={event => { event.preventDefault(); const form = event.currentTarget; void act(() => prepare(form)); }}>
        <label>Mandate address<input name="mandate" pattern="0x[0-9a-fA-F]{40}" required disabled={busy || !!submitted} /></label>
        <label>Mandate ceiling in paper units<input type="password" name="configureCeiling" inputMode="numeric" maxLength="20" autoComplete="off" required disabled={busy || !!submitted} /></label>
        <fieldset disabled={busy || !!submitted}><legend>Approved suppliers</legend>
          {[["folio", "Folio Mill"], ["ochre", "Ochre Press"], ["margin", "Margin Supply"]].map(([name, label]) =>
            <label key={name}><input type="checkbox" name={name} /> {label}</label>)}</fieldset>
        <button className="pill-btn" disabled={busy || !!submitted}>Prepare configuration</button>
      </form>
      {transaction && <><p>Diana chain {transaction.chainId} · Owner {transaction.from} · Mandate {transaction.to}</p>
        <p>Open a scoped Diana EVM window for this mandate. Use the owner account in your wallet or CLI to sign the downloaded call.</p>
        <a download="hando-configure.json" href={"data:application/json," + encodeURIComponent(JSON.stringify(transaction, null, 2))}>Download the unsigned configure transaction</a>
        {addresses.evm && <button className="pill-btn" disabled={busy || !!submitted} onClick={() => act(submit)}>Sign configuration in QoreX</button>}</>}
      {submitted && <p>Transaction {submitted}</p>}
    </details>
  </>;
}
createRoot(document.getElementById("wallet")).render(<QoreChainProvider config={{ network: "testnet" }}><Owner /></QoreChainProvider>);
