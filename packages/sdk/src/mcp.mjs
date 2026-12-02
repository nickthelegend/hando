// A minimal MCP server over stdio (JSON-RPC 2.0, newline-delimited), exposing the Hando tools to
// Claude Desktop, Cursor or any MCP client. No SDK dependency.
import { createInterface } from "node:readline";

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

export function mcpHandler(hando, { name = "hando", version = "0.1.0" } = {}) {
  return async function handle(message) {
    const { id, method, params } = message ?? {};
    const reply = (result) => (id === undefined ? null : { jsonrpc: "2.0", id, result });
    const fail = (code, msg) => (id === undefined ? null : { jsonrpc: "2.0", id, error: { code, message: msg } });
    if (message?.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "Invalid request");
    switch (method) {
      case "initialize":
        return reply({
          protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name, version },
          instructions: hando.instructions,
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools: hando.definitions.map(({ name, description, parameters }) => ({ name, description, inputSchema: parameters })) });
      case "tools/call": {
        const r = await hando.call(params?.name, params?.arguments ?? {});
        return reply({ content: [{ type: "text", text: JSON.stringify(r.content) }], structuredContent: r.content, isError: r.isError });
      }
      default:
        return fail(-32601, "Method not found: " + method);
    }
  };
}

export function serveStdio(hando, options) {
  const handle = mcpHandler(hando, options);
  const lines = createInterface({ input: process.stdin });
  lines.on("line", async (line) => {
    if (!line.trim()) return;
    let response;
    try {
      response = await handle(JSON.parse(line));
    } catch {
      response = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } };
    }
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  });
  return lines;
}
