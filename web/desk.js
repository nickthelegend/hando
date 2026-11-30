import { listingIncident } from "./listing.mjs";
const el = (id) => document.getElementById(id);
const make = (tag, text, css) =>
  Object.assign(document.createElement(tag), {
    textContent: text,
    className: css ?? "",
  });
let runs = [];
function paintIncident(run) {
  const finding = listingIncident(run);
  const panel = el("incident");
  panel.hidden = !finding;
  if (!finding) return;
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
  const run = runs.find((r) => r.id === el("runs").value);
  paintIncident(run);
  for (const id of ["feed", "offers", "record"]) el(id).replaceChildren();
  if (!run) {
    el("feed").append(
      make("p", "No negotiation yet. Start one with npm run agent.", "notice"),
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
      make("span", e.kind === "tool" ? "H" : e.actor.slice(0, 1), "avatar"),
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
    r.append(make("p", "Payment amount and eligibility remain sealed."));
  }
  const details = make("details", "");
  details.append(make("summary", "Inspect evidence"));
  if (run.receipt) details.append(make("code", run.receipt.tx));
  if (run.receipt?.explorer) {
    for (const [key, label] of [
      ["order", "View order on Diana ↗"],
      ["batch", "View settlement on Diana ↗"],
    ]) {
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
  a.href = "/runs/" + run.id + ".json";
  a.target = "_blank";
  a.rel = "noopener";
  details.append(a);
  r.append(details);
}
async function load() {
  el("refresh").disabled = true;
  try {
    const r = await fetch("/api/sessions", { cache: "no-store" });
    if (!r.ok) throw Error();
    const previous = el("runs").value;
    runs = await r.json();
    el("runs").replaceChildren();
    for (const run of runs) {
      const opt = make(
        "option",
        run.mode +
          " · " +
          new Date(run.started).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
      );
      opt.value = run.id;
      el("runs").append(opt);
    }
    if (runs.some((r) => r.id === previous)) el("runs").value = previous;
    paint();
  } catch {
    paintIncident(null);
    el("feed").textContent =
      "Could not load the session ledger. Refresh to retry.";
    el("offers").textContent = "Offers unavailable.";
    el("record").textContent = "Receipt unavailable.";
  } finally {
    el("refresh").disabled = false;
  }
}
el("start").onclick = async () => {
  const button = el("start"),
    status = el("action-status");
  button.disabled = true;
  status.textContent = "Starting a Haiku negotiation…";
  try {
    const response = await fetch("/api/negotiate", { method: "POST" });
    if (!response.ok)
      throw Error(
        response.status === 409
          ? "A negotiation is already running."
          : "Could not start the agent.",
      );
    const { id } = await response.json();
    for (;;) {
      await load();
      const run = runs.find((r) => r.id === id);
      if (!run) throw Error("Could not load the new negotiation.");
      el("runs").value = id;
      paint();
      if (!["Negotiating", "Verifying signatures"].includes(run.status)) {
        status.textContent = run.error ?? run.status;
        break;
      }
      status.textContent =
        run.status === "Verifying signatures"
          ? "Checking signatures on Diana…"
          : "Haiku is negotiating with the three suppliers…";
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  } catch (e) {
    status.textContent = e.message;
  } finally {
    button.disabled = false;
  }
};
el("refresh").onclick = load;
el("runs").onchange = paint;
load();
