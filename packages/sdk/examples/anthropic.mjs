// Claude tool use with Hando. Uses ANTHROPIC_API_KEY when set; otherwise the model-free local buyer.
import { handoTools, demoMarket, toAnthropicTools, runAnthropicToolUse, runLocalBuyer } from "@hando/sdk";

const hando = handoTools({ market: demoMarket({ scenario: "standard" }) }); // add `checkout` to settle on chain
const key = process.env.ANTHROPIC_API_KEY;
if (!key) {
  for (const t of await runLocalBuyer(hando)) console.log(t.name, t.input.seller, JSON.stringify(t.output));
} else {
  const messages = [{ role: "user", content: "Buy one ream of ivory stock at the best final price." }];
  while (!hando.order?.status) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: "claude-haiku-4-5-20251001", max_tokens: 600, system: hando.instructions,
        messages, tools: toAnthropicTools(hando), tool_choice: { type: "any" } }),
    });
    if (!r.ok) throw Error("Anthropic API returned HTTP " + r.status);
    const { content } = await r.json();
    for (const c of content) if (c.type === "tool_use") console.log("Claude ->", c.name, c.input.seller);
    messages.push({ role: "assistant", content }, { role: "user", content: await runAnthropicToolUse(hando, content) });
  }
}
console.log("order:", hando.order, "· signed messages:", hando.session.events.length);
