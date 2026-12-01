import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function deskScript() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("../desk.js", import.meta.url))],
    bundle: true, format: "esm", minify: true, write: false,
  });
  return result.outputFiles[0].contents;
}

export async function buildOwner(output) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  await mkdir(output, { recursive: true });
  await build({
    entryPoints: [path.join(here, "wallet.jsx")], bundle: true, format: "esm",
    splitting: true, minify: true, outdir: output, entryNames: "wallet", chunkNames: "lib-[hash]",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  for (const file of ["index.html", "owner.css"]) await copyFile(path.join(here, file), path.join(output, file));
  await copyFile(path.resolve(here, "../../vendor/fhish/packages/sdk/node_modules/tfhe/tfhe_bg.wasm"), path.join(output, "tfhe_bg.wasm"));
}
