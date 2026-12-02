// OpenAI function calling with Hando. Uses OPENAI_API_KEY when set; otherwise the model-free local buyer.
import { handoTools, demoMarket, toOpenAITools, runOpenAIToolCalls, runLocalBuyer } from "@hando/sdk";

const hando = handoTools({ market: demoMarket({ scenario: "standard" }) }); // add `checkout` to settle on chain
const key = process.env.OPENAI_API_KEY;
if (!key) {
  for (const t of await runLocalBuyer(hando)) console.log(t.name, t.input.seller, JSON.stringify(t.output));
} else {
  const messages = [{ role: "system", content: hando.instructions },
    { role: "user", content: "Buy one ream of ivory stock at the best final price." }];
  while (!hando.order?.status) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o-mini", messages,
        tools: toOpenAITools(hando), tool_choice: "required", parallel_tool_calls: false }),
    });
    if (!r.ok) throw Error("OpenAI API returned HTTP " + r.status);
    const { message } = (await r.json()).choices[0];
    for (const c of message.tool_calls ?? []) console.log("model ->", c.function.name, c.function.arguments);
    messages.push(message, ...(await runOpenAIToolCalls(hando, message.tool_calls)));
  }
}
console.log("order:", hando.order, "· signed messages:", hando.session.events.length);
