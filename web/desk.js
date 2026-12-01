import { listingIncident } from "./listing.mjs";
const el = (id) => document.getElementById(id);
const make = (tag, text, css) =>
  Object.assign(document.createElement(tag), {
    textContent: text,
    className: css ?? "",
  });
let runs = [];
const publicRecord = document.body.dataset.record;
const api = publicRecord ? "https://blind-buyer-api.201-18-198-162.sslip.io" : "";
const archiveId = publicRecord?.split("/").pop()?.replace(".json","");
let selectedId = new URLSearchParams(location.search).get("run") || "";
let followed, timer, archive;
let namedArchive;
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
    ? "Blocked: the agent cannot see its limit"
    : "Listing received";
  panel.querySelector(".response").textContent = reply
    ? "Haiku sent only " + reply.text + " to " + reply.seller + "."
    : "Waiting for the agent’s response.";
  panel.querySelector(".chain-check").textContent = run.receipt?.batch
    ? "Encrypted order check finalized · batch " + run.receipt.batch.batchId
    : run.receipt
      ? "Order submitted · awaiting final batch"
      : "Awaiting an on-chain order.";
}
function paint() {
  stopReplay();
  const run = runs.find((r) => r.id === el("runs").value);
  const live = run?.mode === "Live Diana";
  el("replay-controls").hidden = !(run?.id === archiveId && run?.events.length);
  el("slip-kind").textContent = live ? (run.done ? "Diana receipt" : "Live checkout") : "Archived session";
  const check = run?.receipt?.check;
  const last = run?.events.at(-1);
  el("slip-title").textContent = check?.nothingMoved === true ? "Nothing moved." : check?.nothingMoved === false ? "Payment settled." : run?.status || "Ready for an order.";
  el("slip-detail").textContent = check?.tx ? "Committee confirmed at block " + check.block.toLocaleString() + " · batch " + check.batchId : last ? (last.kind === "offer" ? last.actor + " · " + last.price + " units" : last.actor + " · " + last.text.replaceAll("_"," ") + " → " + last.seller) : "Waiting for a signed quote.";
  const selected = run?.events.findLast(e=>e.kind==="tool" && e.text==="place_order");
  const offer = selected && run.events.find(e=>e.kind==="offer" && e.round==="Final" && e.actor===selected.seller);
  if (check?.tx && offer) {
    const reason = check.nothingMoved && run.market==="premium" ? "The premium quote exceeded the sealed ceiling." :
      check.nothingMoved && run.market==="restricted" ? "This supplier was outside the owner's approved list." : "Diana confirmed the payment outcome.";
    el("slip-detail").textContent = offer.actor + " · " + offer.price + " units. " + reason + " Batch " + check.batchId + ".";
  }
  const proofUrl = run?.receipt?.explorer?.check;
  el("slip-link").hidden = !proofUrl;
  if(proofUrl) el("slip-link").href = proofUrl;
  paintIncident(run);
  for (const id of ["feed", "offers", "record"]) el(id).replaceChildren();
  if (!run) {
    el("feed").append(
      make("p", publicRecord ? "No signed Diana session available." : "No negotiation yet. Start one with npm run agent.", "notice"),
    );
    el("offers").append(
      make("p", "Waiting for the first supplier quote.", "notice"),
    );
    el("record").append(
      make("p", "Setup required · Connect a Fhish buying mandate."),
    );
    return;
  }
  const offers = new Map();
  for (const e of run.events) {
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
    row.append(body);
    el("feed").append(row);
    if (e.kind === "offer") offers.set(e.actor, e);
  }
  if (!run.events.length)
    el("feed").append(
      make("p", run.error ?? "Waiting for Haiku’s first tool call.", "notice"),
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
    el("offers").append(make("p", "Waiting for supplier quotes.", "notice"));
  const r = el("record"),
    v = run.verification;
  r.append(
    make(
      "p",
      run.receipt
        ? run.status
        : v
          ? "Signatures verified"
          : "Awaiting verification",
      "status",
    ),
  );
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
    r.append(make("p", receipt.check ? "Only the zero-movement check is opened by the committee." : "Payment amount and eligibility remain sealed."));
  }
  const details = make("details", "");
  details.append(make("summary", "Inspect evidence"));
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
  a.href = (live ? api : "") + "/runs/" + run.id + ".json";
  a.target = "_blank";
  a.rel = "noopener";
  details.append(a);
  if (run.id === archiveId || run.id === namedArchive?.id) {
    const proof = make("a", "Open settlement proof ↗");
    Object.assign(proof, { href: run.id === archiveId ? "/diana-checkout.json" : "/hando-checkout.json", target: "_blank", rel: "noopener" });
    details.append(proof);
  }
  r.append(details);
}
function show(list, id) {
  runs = list;
  const menu = el("runs");
  menu.replaceChildren();
  for(const r of runs) {
    const time = new Date(r.started).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
    const opt = make("option", (r.mode === "Live Diana" ? (r.noLLM ? "Local buyer" : "Haiku") + " · " + r.market : r.mode + " archive") + " · " + time);
    opt.value=r.id;menu.append(opt);
  }
  if(runs.some(r=>r.id===id)) menu.value=id;
  selectedId=menu.value;
  paint();
}
async function read(url) {
  const r=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!r.ok) throw Error("Ledger unavailable");
  return r.json();
}
async function load() {
  el("refresh").disabled=true;
  try {
    if(publicRecord && !archive) archive=await read(publicRecord);
    if(document.body.dataset.hando && !namedArchive) namedArchive=await read(document.body.dataset.hando);
    const list=await read(api+"/api/sessions");
    if(namedArchive) list.push(namedArchive);
    if(archive) list.push(archive);
    show(list,selectedId);
    const current=runs.find(r=>r.id===selectedId);
    if(current?.mode==="Live Diana" && !current.done && !followed) follow(current.id);
  } catch {
    if(archive && !runs.length) show([namedArchive,archive].filter(Boolean),selectedId || namedArchive?.id || archive.id);
    el("action-status").textContent="Live ledger unavailable. Refresh to reconnect.";
  } finally {el("refresh").disabled=false;}
}
async function follow(id) {
  const token={id};followed=token;
  clearTimeout(timer);
  el("start").disabled=true;
  const tick=async()=>{
    if(followed!==token)return;
    try {
      let run;
      if(publicRecord) run=await read(api+"/api/sessions/"+id);
      else run=(await read("/api/sessions")).find(r=>r.id===id);
      if(followed!==token || !run)return;
      show([run,...runs.filter(r=>r.id!==id)],id);
      if(run.events.length) el("feed").scrollTop=el("feed").scrollHeight;
      el("action-status").textContent=run.error || run.status;
      const done=publicRecord ? run.done : ["Quote selected","Setup required"].includes(run.status) && (run.verification || run.error);
      if(done) {followed=null;el("start").disabled=false;return;}
    } catch {el("action-status").textContent="Connection interrupted. Reconnecting to the same order…";}
    timer=setTimeout(tick,1800);
  };
  await tick();
}
el("start").onclick=async()=>{
  const status=el("action-status");
  el("start").disabled=true;status.textContent="Opening the purchasing desk…";
  try {
    const params=new URLSearchParams({market:el("market").value,mode:el("engine").value});
    const r=await fetch(api+"/api/negotiate?"+params,{method:"POST",signal:AbortSignal.timeout(20000)});
    const data=await r.json().catch(()=>({}));
    if(r.status===409 && data.id) {status.textContent="Following the checkout already in progress.";return follow(data.id);}
    if(!r.ok) throw Error(data.error || "Could not start the buyer.");
    const url=new URL(location.href);url.searchParams.set("run",data.id);history.replaceState(null,"",url);
    await follow(data.id);
  }catch(e){status.textContent=e.message;el("start").disabled=false;}
};
el("refresh").onclick=load;
el("runs").onchange=()=>{
  selectedId=el("runs").value;followed=null;clearTimeout(timer);el("start").disabled=false;
  el("action-status").textContent="";paint();
  const r=runs.find(r=>r.id===selectedId);
  if(r?.mode==="Live Diana" && !r.done)follow(r.id);
};
if(!publicRecord) {
  el("start").textContent="Run a local negotiation";
  el("action-status").textContent="Local desk · quote negotiation and signature verification.";
}
load();
