import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes } from "node:crypto";

export const nativeMax = 60000n; // uqor
export const evmMax = 285000000000000000n; // wei
export const maxGoods = 100000000000000n; // 100 paper units
export const relayMax = 190000000000000000n;
export const buyerReserve = nativeMax * 10n ** 12n + evmMax + maxGoods;
export const relayReserve = nativeMax * 10n ** 12n + relayMax;
export const reservation = buyerReserve + relayReserve;
export const dailyCap = 1400000000000000000n;
const hour = 3600000;

export function budget(dir) {
  const file = path.join(dir, "admissions.json");
  const db = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file))
    : { salt: randomBytes(32).toString("hex"), entries: {} };
  for (const e of Object.values(db.entries))
    if (!e.closed && BigInt(e.charge) < reservation)
      e.charge = String(reservation);
  function save() {
    fs.writeFileSync(file + ".tmp", JSON.stringify(db), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  }
  function reserve(id, visitor, now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10);
    const tag = createHmac("sha256", db.salt).update(visitor).digest("hex");
    const entries = Object.values(db.entries);
    const stop = (message) => {
      throw Object.assign(Error(message), { status: 429 });
    };
    if (entries.filter((e) => e.tag === tag && e.time > now - hour).length >= 2)
      stop("Two runs per visitor per hour. Try again later.");
    const used = entries
      .filter((e) => !e.closed || (e.day <= day && e.closed >= day))
      .reduce((v, e) => v + BigInt(e.charge), 0n);
    if (used + reservation > dailyCap)
      stop("The 1.4 QOR daily allowance is reserved. It resets at 00:00 UTC.");
    db.entries[id] = { tag, time: now, day, charge: String(reservation) };
    save();
  }
  function reconcile(id, wei) {
    if (!db.entries[id] || wei < 0n || wei > reservation)
      throw Error("Invalid charge reconciliation");
    db.entries[id].charge = String(wei);
    db.entries[id].closed = new Date().toISOString().slice(0, 10);
    save();
  }
  return { reserve, reconcile };
}
