#!/usr/bin/env node
// hando-mcp: the Hando tools over MCP stdio. Logs go to stderr; stdout carries only JSON-RPC.
import { serveStdio } from "../src/mcp.mjs";
import { toolsFromEnv } from "../src/env.mjs";

try {
  const hando = toolsFromEnv();
  serveStdio(hando, { name: "hando", version: "0.1.0" });
  console.error("hando-mcp ready · tools: " + hando.definitions.map((d) => d.name).join(", ") +
    (process.env.HANDO_MANDATE ? " · mandate " + process.env.HANDO_MANDATE : " · no mandate configured (orders are not submitted)"));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
