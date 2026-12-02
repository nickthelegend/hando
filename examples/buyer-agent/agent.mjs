import { sealBudget, handoTools, toAnthropicTools, runAnthropicToolUse } from "@hando/sdk";

export function prepareOwner(config) {
  return sealBudget(config);
}
export function createBuyer({ market, agentKeys, checkout, onEvent }) {
  const hando = handoTools({ market, agentKeys, checkout, onEvent, agentName: "Claude Haiku" });
  const tools = toAnthropicTools(hando);
  return { hando, tools, dispatch: content => runAnthropicToolUse(hando, content) };
}
