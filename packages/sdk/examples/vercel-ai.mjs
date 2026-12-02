// Vercel AI SDK with Hando: npm i ai (and @ai-sdk/anthropic to use a model).
import { tool, jsonSchema } from "ai";
import { handoTools, demoMarket, toVercelAITools } from "@hando/sdk";

const hando = handoTools({ market: demoMarket({ scenario: "standard" }) }); // add `checkout` to settle on chain
const tools = toVercelAITools(hando, { tool, jsonSchema });

if (process.env.ANTHROPIC_API_KEY) {
  const { generateText, stepCountIs } = await import("ai");
  const { anthropic } = await import("@ai-sdk/anthropic").catch(() => {
    throw Error("Setup required · npm i @ai-sdk/anthropic");
  });
  const { steps } = await generateText({ model: anthropic("claude-haiku-4-5"), system: hando.instructions, tools,
    prompt: "Buy one ream of ivory stock at the best final price.", stopWhen: stepCountIs(10) });
  for (const s of steps) for (const c of s.toolCalls) console.log("model ->", c.toolName, c.input.seller);
} else {
  // No model: drive the same AI SDK tool objects the way generateText would.
  for (const name of ["request_quote", "request_discount"])
    for (const seller of hando.suppliers) console.log(name, seller, JSON.stringify(await tools[name].execute({ seller }, { toolCallId: name + seller, messages: [] })));
  const best = hando.session.events.filter((e) => e.round === "Final").sort((a, b) => a.price - b.price)[0];
  console.log("place_order", best.actor, JSON.stringify(await tools.place_order.execute({ seller: best.actor }, { toolCallId: "order", messages: [] })));
}
console.log("order:", hando.order, "· signed messages:", hando.session.events.length);
