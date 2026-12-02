// Thin adapters from handoTools() to each framework's tool format. None of them adds a dependency:
// the Vercel AI SDK and LangChain helpers take that library's own constructors as arguments.
const text = (value) => JSON.stringify(value);

// Anthropic Messages API tool use.
export const toAnthropicTools = (hando) =>
  hando.definitions.map(({ name, description, parameters }) => ({ name, description, input_schema: parameters }));
export async function runAnthropicToolUse(hando, content) {
  const results = [];
  for (const block of content.filter((c) => c.type === "tool_use")) {
    const r = await hando.call(block.name, block.input, { toolCallId: block.id });
    results.push({ type: "tool_result", tool_use_id: block.id, content: text(r.content), ...(r.isError && { is_error: true }) });
  }
  return results;
}

// OpenAI Chat Completions / Responses function calling (strict schemas).
export const toOpenAITools = (hando) =>
  hando.definitions.map(({ name, description, parameters }) => ({ type: "function", function: { name, description, parameters, strict: true } }));
export async function runOpenAIToolCalls(hando, toolCalls = []) {
  const messages = [];
  for (const c of toolCalls) {
    let input;
    try { input = JSON.parse(c.function.arguments || "{}"); } catch { input = null; }
    const r = await hando.call(c.function.name, input, { toolCallId: c.id });
    messages.push({ role: "tool", tool_call_id: c.id, content: text(r.content) });
  }
  return messages;
}

// Vercel AI SDK: pass { tool, jsonSchema } from "ai".
export function toVercelAITools(hando, { tool, jsonSchema }) {
  if (typeof tool !== "function" || typeof jsonSchema !== "function") throw Error("Pass { tool, jsonSchema } from the 'ai' package.");
  return Object.fromEntries(hando.definitions.map(({ name, description, parameters }) => {
    const schema = jsonSchema(parameters);
    return [name, tool({ description, inputSchema: schema, parameters: schema,
      execute: async (input, options) => (await hando.call(name, input, { toolCallId: options?.toolCallId })).content })];
  }));
}

// LangChain: pass { DynamicStructuredTool } from "@langchain/core/tools".
export function toLangChainTools(hando, { DynamicStructuredTool }) {
  if (typeof DynamicStructuredTool !== "function") throw Error("Pass { DynamicStructuredTool } from '@langchain/core/tools'.");
  return hando.definitions.map(({ name, description, parameters }) => new DynamicStructuredTool({
    name, description, schema: parameters,
    func: async (input, _runManager, config) => text((await hando.call(name, input, { toolCallId: config?.toolCall?.id })).content),
  }));
}
