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

function Owner() {
  const { connect, disconnect } = useConnect();
  const { addresses } = useAccount();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [download, setDownload] = useState("");
  const [sealedLimit, setSealedLimit] = useState(null);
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
    setDownload(""); setSealedLimit(null); setTransaction(null); setSubmitted("");
    const owner = toQorAddress(addresses.evm);
    const native = getQorexNative();
    if (!native?.capabilities?.includes("signArbitrary"))
      throw Error("Setup required · Update QoreX to a version with hybrid message signing.");
    await checkAccount(provider.current, owner);
    await native.enable(network);
    if ((await native.getKey(network)).bech32Address !== owner) throw Error("Select the same account on both QoreX lanes.");
    if (!/^(0|[1-9][0-9]{0,19})$/.test(input.value) || BigInt(input.value) >= 2n ** 64n)
      throw Error("Enter a whole number from 0 through 18446744073709551615.");
    const value = BigInt(input.value);
    input.value = "";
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
    setSealedLimit(sealed);
    setDownload(URL.createObjectURL(new Blob([JSON.stringify(sealed) + "\n"], { type: "application/json" })));
    setStatus("Limit sealed. Diana’s registered key verified the owner signature. Save the file or configure your own mandate below.");
  }
  async function prepare(form) {
    setTransaction(null);
    const address = addresses.evm;
    await checkAccount(provider.current, toQorAddress(address));
    setStatus("Checking your mandate and attesting encrypted inputs…");
    const { prepareMandate } = await import("./mandate.js");
    const tx = await prepareMandate(sealedLimit, address, form.elements.mandate.value.trim(),
      ["folio", "ochre", "margin"].map(name => form.elements[name].checked));
    await checkAccount(provider.current, toQorAddress(address));
    setTransaction(tx);
    setStatus("Diana accepted the configuration in simulation. Review and sign to apply it.");
  }
  async function submit() {
    await checkAccount(provider.current, toQorAddress(transaction.from));
    const hash = await provider.current.request({ method: "eth_sendTransaction", params: [transaction] });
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
      <button className="pill-btn" disabled={busy} onClick={() => { setDownload(""); setSealedLimit(null); setTransaction(null); setSubmitted(""); setStatus(""); disconnect(); }}>Disconnect</button>
    </> : <button className="pill-btn" disabled={busy} onClick={() => act(attach)}>Connect QoreX</button>}
    <p role="status">{status}</p>
    {download && <a href={download} download="hando-owner-limit.json">Download signed, encrypted limit</a>}
    {sealedLimit && <details><summary>Configure an existing mandate</summary>
      <p>Use an unconfigured Diana HandoMandate you own. Choose the mills that may receive payment. Your wallet pays the configuration fee.</p>
      <form onChange={() => setTransaction(null)} onSubmit={event => { event.preventDefault(); const form = event.currentTarget; void act(() => prepare(form)); }}>
        <label>Mandate address<input name="mandate" pattern="0x[0-9a-fA-F]{40}" required disabled={busy || !!submitted} /></label>
        <fieldset disabled={busy || !!submitted}><legend>Approved suppliers</legend>
          {[["folio", "Folio Mill"], ["ochre", "Ochre Press"], ["margin", "Margin Supply"]].map(([name, label]) =>
            <label key={name}><input type="checkbox" name={name} /> {label}</label>)}</fieldset>
        <button className="pill-btn" disabled={busy || !!submitted}>Prepare configuration</button>
      </form>
      {transaction && <><p>Open a scoped Diana EVM window for this mandate. If QoreX cannot send EVM transactions, use the same owner account in an EVM signer with the downloaded transaction.</p>
        <a download="hando-configure.json" href={"data:application/json," + encodeURIComponent(JSON.stringify({ chainId: 9800, ...transaction }))}>Download configuration transaction</a>
        <button className="pill-btn" disabled={busy || !!submitted} onClick={() => act(submit)}>Sign configuration in QoreX</button></>}
      {submitted && <p>Transaction {submitted}</p>}
    </details>}
  </>;
}
createRoot(document.getElementById("wallet")).render(<QoreChainProvider config={{ network: "testnet" }}><Owner /></QoreChainProvider>);
