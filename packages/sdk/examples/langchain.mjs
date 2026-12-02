// LangChain with Hando: npm i @langchain/core (and @langchain/anthropic to use a model).
import { DynamicStructuredTool } from "@langchain/core/tools";
import { handoTools, demoMarket, toLangChainTools } from "@hando/sdk";

const hando = handoTools({ market: demoMarket({ scenario: "standard" }) }); // add `checkout` to settle on chain
const tools = Object.fromEntries(toLangChainTools(hando, { DynamicStructuredTool }).map((t) => [t.name, t]));

if (process.env.ANTHROPIC_API_KEY) {
  const { ChatAnthropic } = await import("@langchain/anthropic").catch(() => {
    throw Error("Setup required · npm i @langchain/anthropic");
  });
  const model = new ChatAnthropic({ model: "claude-haiku-4-5" }).bindTools(Object.values(tools));
  const messages = [["system", hando.instructions], ["human", "Buy one ream of ivory stock at the best final price."]];
  while (!hando.order?.status) {
    const ai = await model.invoke(messages);
    messages.push(ai);
    for (const call of ai.tool_calls ?? []) messages.push(await tools[call.name].invoke({ ...call, type: "tool_call" }));
  }
} else {
  // No model: invoke the LangChain tools directly, as an agent executor would.
  for (const name of ["request_quote", "request_discount"])
    for (const seller of hando.suppliers) console.log(name, seller, await tools[name].invoke({ seller }));
  const best = hando.session.events.filter((e) => e.round === "Final").sort((a, b) => a.price - b.price)[0];
  console.log("place_order", best.actor, await tools.place_order.invoke({ seller: best.actor }));
}
console.log("order:", hando.order, "· signed messages:", hando.session.events.length);
