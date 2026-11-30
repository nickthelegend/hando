// Restart the published coprocessor on its Diana ceremony using app-owned state.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "@fhish/node/src/lib.mjs";
import { accountKeys } from "@fhish/node/src/deploy.mjs";
import { startCoprocessor } from "@fhish/node/src/coprocessor.mjs";
const dir = path.resolve(".diana/relay");
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const original = path.join(ROOT, ".data/diana");
if (!fs.existsSync(path.join(dir, "keys")))
  fs.symlinkSync(path.join(original, "keys"), path.join(dir, "keys"));
const destination = path.join(dir, "coprocessor");
if (!fs.existsSync(destination)) {
  fs.cpSync(path.join(original, "coprocessor"), destination, {
    recursive: true,
    mode: fs.constants.COPYFILE_FICLONE,
  });
}
const service = await startCoprocessor({
  network: "diana",
  port: 8820,
  privateKey: accountKeys("diana").coprocessor,
  dataDir: dir,
  batchEveryMs: 6000,
});
process.on("SIGTERM", async () => {
  await service.close();
  process.exit(0);
});
