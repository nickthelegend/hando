// Bundle the SDK (and the repo modules it reuses) into dist/; npm dependencies stay external.
import { createRequire } from "node:module";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
// esbuild comes from the desk's owner build (web/owner) when the SDK has no node_modules of its own.
const { build } = await import("esbuild").catch(() =>
  import(createRequire(new URL("../../../web/owner/package.json", import.meta.url)).resolve("esbuild")));
await rm(root + "dist", { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: { index: "src/index.mjs", "hando-mcp": "bin/hando-mcp.mjs" },
  bundle: true, platform: "node", format: "esm", target: "node20", splitting: true,
  outdir: "dist", outExtension: { ".js": ".mjs" }, chunkNames: "chunk-[hash]",
  external: ["viem", "viem/*", "cosmjs-types/*", "@qorechain/*", "node-tfhe", "tfhe"],
  legalComments: "none", logLevel: "warning",
});
console.log("built", root + "dist");
