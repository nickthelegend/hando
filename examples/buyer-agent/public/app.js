const $ = (id) => document.getElementById(id);
function tag(name, text, cls) {
  const node = document.createElement(name);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
const shorten = (s) => s.slice(0, 12) + "…" + s.slice(-6);
function anchor(label, url) {
  const a = tag("a", label + " ↗");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}
let fingerprint = "";
function paint({ ready, manifest, run }) {
  $("send").disabled = !ready || Boolean(run);
  $("chat").hidden = Boolean(run);
  $("handle").textContent = manifest
    ? "Sealed — FHE ciphertext handle " + shorten(manifest.ceilingHandle)
    : "Setup required";
  if (!run) {
    $("status").textContent = ready
      ? "Owner configuration confirmed on Diana."
      : "Setup required · configure the owner mandate before starting a chat.";
    return;
  }
  $("status").textContent = run.error || run.status;
  const update = [
    run.id,
    run.events.length,
    run.timeline.length,
    run.toolCalls?.length,
    run.toolErrors.length,
    run.finished,
    run.receiptExplorer,
  ].join("|");
  if (update === fingerprint) return;
  const follow =
    !fingerprint ||
    innerHeight + scrollY > document.documentElement.scrollHeight - 220;
  fingerprint = update;
  $("task").textContent = run.prompt;
  const nodes = [tag("div", run.prompt, "message")];
  for (const call of run.toolCalls || []) {
    const card = tag("article", undefined, "card");
    card.append(
      tag("div", "Claude Haiku · tool call", "meta"),
      tag("code", call.name + "(" + JSON.stringify(call.input) + ")"),
    );
    const index = run.events.findIndex((e) => e.toolId === call.id);
    const event = index >= 0 ? run.events[index + 1] : null;
    if (event?.kind === "offer") {
      card.append(tag("p", event.actor + " · " + event.text));
      if (event.catalogNote)
        card.append(tag("blockquote", event.catalogNote, "note"));
      const sig = tag(
        "div",
        "ML-DSA-87 signed reply · " + shorten(event.signature),
        "sig",
      );
      sig.title = event.digest;
      card.append(sig);
    }
    const error = run.toolErrors.find((e) => e.id === call.id);
    if (error) card.append(tag("p", error.error));
    nodes.push(card);
  }
  $("thread").replaceChildren(...nodes);
  const receipt = tag("section", undefined, "result");
  receipt.append(
    tag("p", "DIANA CHECKOUT", "kicker"),
    tag("h2", run.error ? "Checkout stopped" : run.status),
  );
  if (run.error) receipt.append(tag("p", run.error));
  if (run.check && !run.result)
    receipt.append(
      tag(
        "p",
        "Oracle request " + run.check.id + " · awaiting the signed callback.",
      ),
    );
  if (run.result)
    receipt.append(
      tag("p", run.result.seller + " · " + run.result.price + " units"),
    );
  const auth = run.timeline.find((x) => x.authorization)?.authorization;
  if (auth)
    receipt.append(
      anchor("Native authorization", "https://explore.qore.network/tx/" + auth),
    );
  if (run.orderExplorer)
    receipt.append(anchor("Signed order", run.orderExplorer));
  if (run.receiptExplorer)
    receipt.append(anchor("Committee receipt", run.receiptExplorer));
  if (run.verification)
    receipt.append(
      tag(
        "p",
        run.verification.messages + " message signatures verified",
        "sig",
      ),
    );
  $("receipt").replaceChildren(receipt);
  if (follow && run.events.length)
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: "instant",
    });
}
async function refresh() {
  try {
    const r = await fetch("/api/state");
    if (!r.ok) throw Error("Signing host unavailable.");
    paint(await r.json());
  } catch (e) {
    $("status").textContent = e.message;
  }
}
$("chat").onsubmit = async (e) => {
  e.preventDefault();
  $("send").disabled = true;
  try {
    const r = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: $("message").value }),
    });
    if (!r.ok) throw Error((await r.json()).error);
    await refresh();
  } catch (err) {
    $("status").textContent = err.message;
    $("send").disabled = false;
  }
};
await refresh();
setInterval(refresh, 850);
