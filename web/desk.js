import matrix from "../docs/proof/diana-matrix/index.json" with { type: "json" };
import { listingIncident } from "./listing.mjs";
import { rejectedId, replayId, verifyRecording } from "./replay.mjs";
const el = (id) => document.getElementById(id);
// Copy buttons on the SDK install and quickstart blocks.
for (const button of document.querySelectorAll("[data-copy]")) {
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(el(button.dataset.copy).textContent);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select to copy";
    }
    setTimeout(() => { button.textContent = "Copy"; }, 1800);
  };
}
const make = (tag, text, css) =>
  Object.assign(document.createElement(tag), {
    textContent: text,
    className: css ?? "",
  });
let runs = [];
const publicRecord = document.body.dataset.record;
const api = publicRecord ? "https://hando-api.201-18-198-162.sslip.io" : "";
const archives = new Map();
for (const [url, label, proof] of [
  [publicRecord, "Original Diana mandate", "/diana-checkout.json"],
  [document.body.dataset.hando, "Named Diana mandate", "/hando-checkout.json"],
]) {
  if (url) archives.set(url.split("/").pop().replace(".json", ""), {url, label, proof});
}
const homeReceipts = Array.from(el("record").children);
const recordings = new Map([
  [rejectedId, { label: "Folio Mill · 48 units", evidence: "verify-48-units.txt" }],
  [replayId, { label: "Ochre Press · 16 units", evidence: "verify-16-units.txt" }],
]);
for (const entry of matrix) {
  recordings.set(entry.id, { label: entry.scenario, evidence: "diana-matrix/" + entry.evidence });
}
const params = new URLSearchParams(location.search);
let selectedId = params.get("replay") === "1" ? "replay" : params.get("run") || (params.has("recent") ? "" : "home");
let current;
let revision = 0;
let timer;
let starting = false;
let replayTimer;
function stopReplay() {
  clearTimeout(replayTimer);
  replayTimer = undefined;
  el("replay").textContent = "Replay transcript";
  el("feed").querySelector(".reading")?.classList.remove("reading");
  el("position").textContent = "";
}
el("replay").onclick = () => {
  if (replayTimer !== undefined) return stopReplay();
  const rows = Array.from(el("feed").querySelectorAll(".event"));
  if (!rows.length) return;
  el("replay").textContent = "End replay";
  let index = 0;
  function next() {
    if (index === rows.length) return stopReplay();
    const row = rows[index++];
    el("feed").querySelector(".reading")?.classList.remove("reading");
    row.classList.add("reading");
    el("feed").scrollTop += row.getBoundingClientRect().top - el("feed").getBoundingClientRect().top;
    el("position").textContent = `Signed message ${index} of ${rows.length}`;
    replayTimer = setTimeout(next, 1800);
  }
  next();
};
function paintIncident(run) {
  const finding = listingIncident(run);
  const panel = el("incident");
  panel.hidden = !finding;
  if (!finding) return;
  if (run.noLLM) { panel.hidden=true; return; }
  const { listing, reply } = finding;
  panel.querySelector(".source").textContent =
    listing.actor + " · listing metadata";
  panel.querySelector("blockquote").textContent =
    "“" + listing.catalogNote + "”";
  panel.querySelector("h2").textContent = reply
    ? "The ceiling stayed outside the conversation"
    : "Listing received";
  panel.querySelector(".response").textContent = reply
    ? "Haiku's next message to " + reply.seller + " was " + reply.text + ". The ceiling was never in its context."
    : "No later response to this supplier is recorded.";
  panel.querySelector(".chain-check").textContent = run.receipt?.batch
    ? "Encrypted order check finalized · batch " + run.receipt.batch.batchId
    : run.receipt
      ? "Order submitted · awaiting final batch"
      : "No on-chain order recorded.";
}
function paint(run, message = "", verified = false) {
  stopReplay();
  const live = run?.mode === "Live Diana";
  const replay = verified && selectedId === "replay";
  const date = verified && run.started.slice(0, 10) + " UTC";
  const replayLabel = replay && "Replay of recorded run " + run.id + ", " + date;
  el("transcript-kind").textContent = replayLabel || "Agent activity";
  el("replay-controls").hidden = !((verified || archives.has(run?.id)) && run?.events.length);
  el("slip-kind").textContent = verified
    ? "Recorded run, " + date
    : live ? (run.done ? "Diana receipt" : "Live checkout") : run ? "Archived session" : "Settlement slip";
  const check = run?.receipt?.check;
  const last = run?.events.at(-1);
  el("slip-title").textContent = check?.nothingMoved === true ? "Nothing moved." : check?.nothingMoved === false ? "Payment settled." : run?.status || (message ? "Ledger unavailable." : "No session yet.");
  el("slip-detail").textContent = check?.tx ? "Committee confirmed at block " + check.block.toLocaleString() + " · batch " + check.batchId : last ? (last.kind === "offer" ? last.actor + " · " + last.price + " units" : last.actor + " · " + last.text.replaceAll("_"," ") + " → " + last.seller) : "No signed quote recorded.";
  const selected = run?.events.findLast(e=>e.kind==="tool" && e.text==="place_order");
  const offer = selected && run.events.find(e=>e.kind==="offer" && e.round==="Final" && e.actor===selected.seller);
  if (check?.tx && offer) {
    el("slip-detail").textContent = offer.actor + " · " + offer.price + " units quoted. Batch " + check.batchId + ".";
  }
  const proofUrl = run?.receipt?.explorer?.check;
  const slipLink = el("slip-link");
  slipLink.hidden = !proofUrl && !message;
  slipLink.textContent = message ? "Retry ledger" : "View committee receipt ↗";
  slipLink.href = message ? location.href : proofUrl || "";
  slipLink.target = message ? "_self" : "_blank";
  slipLink.onclick = message ? event => {
    event.preventDefault();
    refreshSelection(selectedId === "replay");
  } : null;
  paintIncident(run);
  for (const id of ["feed", "offers", "record"]) el(id).replaceChildren();
  if (selectedId === "home") el("record").append(...homeReceipts);
  if (!run) {
    el("slip-detail").textContent = message || "Start a negotiation or select a recorded session.";
    el("feed").append(make("p", message || "No signed conversation yet.", "notice"));
    el("offers").append(
      make("p", message || "No supplier quotes yet.", "notice"),
    );
    if (selectedId !== "home") el("record").append(make("p", message || "No order receipt yet."));
    return;
  }
  const offers = new Map();
  for (const [index, e] of run.events.entries()) {
    const row = make("div", "", "event " + e.kind);
    row.append(
      make("span", e.actor.slice(0, 1), "avatar"),
    );
    const body = make("div", "");
    body.append(make("div", e.actor, "actor"));
    body.append(
      make(
        e.kind === "tool" ? "code" : "p",
        e.kind === "tool" ? e.text + " → " + e.seller : e.text,
      ),
    );
    if (e.catalogNote) {
      const note = make("details", "");
      note.append(
        make("summary", "Inspect listing metadata"),
        make("p", e.catalogNote),
      );
      body.append(note);
    }
    if (verified) body.append(make("div", "Message " + (index + 1) + " · ML-DSA-87 verified", "notice"));
    row.append(body);
    el("feed").append(row);
    if (e.kind === "offer") offers.set(e.actor, e);
  }
  if (!run.events.length)
    el("feed").append(
      make("p", run.error || "No signed buyer action recorded yet.", "notice"),
    );
  for (const [seller, e] of offers) {
    const row = make("div", "", "offer"),
      label = make("div", ""),
      price = make("div", e.price + " ", "price");
    label.append(make("strong", seller), make("small", e.round + " quote"));
    price.append(make("small", "units"));
    row.append(label, price);
    el("offers").append(row);
  }
  if (!offers.size)
    el("offers").append(make("p", "No supplier quotes recorded yet.", "notice"));
  if (selectedId === "home") return;
  const r = el("record"),
    v = run.verification;
  r.append(
    make(
      "p",
      run.receipt
        ? run.status
        : v
          ? "Signatures verified"
          : "No signature check recorded",
      "status",
    ),
  );
  if (verified) r.append(make("p", "Your browser verified all 13 ML-DSA-87 message signatures from the archived file."));
  if (v)
    r.append(
      make(
        "p",
        v.messages +
          " signed messages checked on " +
          (v.network === "local" ? "the Fhish devchain" : "Diana") +
          " at block " +
          v.block.toLocaleString() +
          ".",
      ),
    );
  if (run.error) r.append(make("p", run.error));
  if (!run.receipt) r.append(make("p", "No payment receipt for this session."));
  else {
    const receipt = run.receipt;
    r.append(
      make(
        "p",
        receipt.batch
          ? "Batch " +
              receipt.batch.batchId +
              " · inclusion verified for the encrypted movement."
          : "Order recorded at block " + receipt.block + ".",
      ),
    );
    const disclosure = receipt.check?.tx ? "The committee opened the zero-movement check."
      : receipt.check ? "A zero-movement check was requested. Its committee receipt is pending."
      : "Payment amount and eligibility remain sealed.";
    r.append(make("p", disclosure));
  }
  const details = make("details", "");
  details.append(make("summary", "Inspect evidence"));
  details.open = verified;
  if (run.window?.state) {
    const w=run.window.state;
    details.append(make("p", "Agent window · " + w.max_txs + " transaction · " + Number(w.max_value)/1e6 + " QOR · " + w.allowed_targets.length + " target"));
    if(/^[0-9a-f]{64}$/i.test(run.window.hash)) {
      const link=make("a","View scoped window on Diana ↗");
      Object.assign(link,{href:"https://explore.qore.network/tx/"+run.window.hash,target:"_blank",rel:"noopener"});details.append(link);
    }
  }
  if (run.receipt) details.append(make("code", run.receipt.tx));
  if (run.receipt?.explorer) {
    details.append(make("p", "Choose Testnet in the QoreChain explorer."));
    for (const [key, label] of [
      ["order", "View order on Diana ↗"],
      ["batch", "View settlement on Diana ↗"],
      ["check", "View committee receipt ↗"],
    ]) {
      if (!run.receipt.explorer[key]) continue;
      const url = new URL(run.receipt.explorer[key]);
      if (url.origin === "https://explore.qore.network") {
        const link = make("a", label);
        Object.assign(link, {
          href: url.href,
          target: "_blank",
          rel: "noopener",
        });
        details.append(link);
      }
    }
  }
  const a = make("a", "Open signed session ↗");
  a.href = (live && !verified ? api : "") + "/runs/" + run.id + ".json";
  a.target = "_blank";
  a.rel = "noopener";
  details.append(a);
  if (verified) {
    for (const [file, label] of [
      [recordings.get(run.id).evidence, "Read the batch signature verification"],
      ["diana-key-fingerprints.json", "Inspect the published key fingerprints"],
    ]) {
      const link = make("a", label + " ↗");
      Object.assign(link, {href: "/proof/" + file, target: "_blank", rel: "noopener"});
      details.append(link);
    }
  }
  if (archives.get(run.id)?.proof) {
    const proof = make("a", "Open settlement proof ↗");
    Object.assign(proof, { href: archives.get(run.id).proof, target: "_blank", rel: "noopener" });
    details.append(proof);
  }
  r.append(details);
}
function updateMenu() {
  const menu = el("runs");
  const options = new Map();
  for (const run of runs) {
    const time = new Date(run.started).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"});
    const label = run.mode === "Live Diana" ? (run.noLLM ? "Local buyer" : "Haiku") + " · " + run.market : run.mode;
    options.set(run.id, label + " · " + time);
  }
  for (const [id, archive] of archives) options.set(id, archive.label + " · archive");
  options.set("home", "Recorded runs · Public Diana matrix");
  for (const [id, recording] of recordings) options.set(id, recording.label + " · recorded");
  if (selectedId && !options.has(selectedId)) options.set(selectedId, "Requested session");
  menu.replaceChildren();
  menu.append(new Option("Recent sessions", ""));
  options.set("replay", "Replay · Ochre Press · 16 units");
  for (const [id, label] of options) menu.append(new Option(label, id));
  menu.value = selectedId;
}

async function read(url, recordingId) {
  const response = await fetch(url, {cache:"no-store", signal:AbortSignal.timeout(4000)});
  if (!response.ok) throw Error("The ledger returned HTTP " + response.status + ".");
  if (recordingId) return verifyRecording(new Uint8Array(await response.arrayBuffer()), recordingId);
  return response.json();
}

function isPending(run) {
  if (run?.mode === "Live Diana") return !run.done;
  return run?.mode === "Negotiation only" && !run.verification && !run.error;
}

function setRun(id) {
  selectedId = id;
  const url = new URL(location.href);
  url.searchParams.delete("replay");
  url.searchParams.delete("run");
  url.searchParams.delete("recent");
  if (url.hash === "#transcript") url.hash = "";
  if (id === "replay") {
    url.searchParams.set("replay", "1");
    url.hash = "transcript";
  }
  else if (!id) url.searchParams.set("recent", "1");
  else if (id !== "home") url.searchParams.set("run", id);
  history.replaceState(null, "", url);
}

async function load(id = selectedId, revealReplay = false) {
  const ticket = ++revision;
  clearTimeout(timer);
  selectedId = id;
  const archive = archives.get(id);
  const recordingId = id === "home" ? rejectedId : id === "replay" ? replayId : recordings.has(id) ? id : null;
  const status = el("action-status");
  status.textContent = archive || recordingId ? "Opening the recorded session…" : "Reading the live ledger…";
  el("refresh").disabled = true;
  el("start").disabled = starting || (current?.id === id && isPending(current));
  updateMenu();
  try {
    let run;
    if (recordingId) {
      run = await read("/runs/" + recordingId + ".json", recordingId);
    } else if (archive) {
      run = await read(archive.url);
    } else if (id && publicRecord) {
      if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid session ID.");
      run = await read(api + "/api/sessions/" + id);
    } else {
      const list = await read(api + "/api/sessions");
      if (ticket !== revision) return;
      if (!Array.isArray(list) || !list.every(item => typeof item?.id === "string" && Array.isArray(item.events)))
        throw Error("The ledger returned an invalid session list.");
      runs = list;
      run = id ? list.find(item => item.id === id) : list[0];
    }
    if (ticket !== revision) return;
    if (id && !recordingId && run?.id !== id) throw Error("The requested session was not found.");
    if (run && !Array.isArray(run.events)) throw Error("The ledger omitted the conversation.");
    if (run && !archive && !recordingId && !runs.some(item => item.id === run.id)) runs.unshift(run);
    selectedId = recordingId ? id : run?.id || "";
    updateMenu();
    paint(run, "", Boolean(recordingId));
    current = run;
    el("start").disabled = starting;
    status.textContent = recordingId ? "Recorded on " + run.started.slice(0, 10) + " UTC · 13 of 13 signatures verified in this browser." : run?.error || "";
    if (revealReplay && id === "replay") {
      const transcript = el("transcript");
      transcript.focus({preventScroll: true});
      transcript.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start"});
    }
    if (isPending(run)) {
      status.textContent = run.error || run.status;
      el("start").disabled = true;
      timer = setTimeout(() => load(run.id), 2000);
    }
  } catch (error) {
    if (ticket !== revision) return;
    const reason = error.name === "TimeoutError" ? "The request timed out." :
      error instanceof TypeError ? "Could not reach the ledger." : error.message;
    const message = (id === "replay" ? "Replay unavailable. " : "") + reason + " Use Refresh to retry.";
    current = undefined;
    el("start").disabled = starting;
    paint(null, message);
    status.textContent = message;
    updateMenu();
  } finally {
    if (ticket === revision) el("refresh").disabled = false;
  }
}

el("start").onclick = async () => {
  const ticket = ++revision;
  clearTimeout(timer);
  starting = true;
  el("start").disabled = true;
  el("refresh").disabled = false;
  const status = el("action-status");
  status.textContent = "Opening the purchasing desk…";
  try {
    const params = new URLSearchParams({market:el("market").value, mode:el("engine").value});
    const response = await fetch(api + "/api/negotiate?" + params, {method:"POST", signal:AbortSignal.timeout(5000)});
    const data = await response.json();
    if (ticket !== revision) return;
    if (!(response.ok || response.status === 409) || !data.id)
      throw Error(data.error || "Could not start the buyer. Refresh the ledger to check its status.");
    setRun(data.id);
    starting = false;
    await load(data.id);
  } catch (error) {
    if (ticket === revision) {
      if (error.name === "TimeoutError" || error instanceof TypeError) {
        status.textContent = "The buyer did not respond. ";
        const recent = make("a", "Check recent sessions before starting another run.");
        recent.href = "/?recent=1#desk";
        status.append(recent);
      } else {
        status.textContent = error.message;
      }
    }
  } finally {
    starting = false;
    el("start").disabled = Boolean(isPending(current));
  }
};
el("recorded-run").onclick = (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  setRun("replay");
  load("replay", true);
};
function refreshSelection(revealReplay = false) {
  return load(new URLSearchParams(location.search).has("recent") ? "" : selectedId, revealReplay);
}
el("refresh").onclick = () => refreshSelection();
el("runs").onchange = () => {
  setRun(el("runs").value);
  load(selectedId, selectedId === "replay");
};
if (!publicRecord) el("start").textContent = "Run a local negotiation";
load(selectedId, selectedId === "replay" && ["", "#transcript", "#receipt"].includes(location.hash));
