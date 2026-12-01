import init, * as wasm from "tfhe";
import { dianaProofKeys, proveDianaInput } from "../../scripts/diana-input.mjs";

export async function proveInputs(chainId, executor, user, app, values) {
  const [keys] = await Promise.all([dianaProofKeys("/owner/public-key", "/owner/crs"), init()]);
  return values.map(value => proveDianaInput(wasm, keys, {chainId, executor, user, app},
    typeof value === "boolean" ? 0 : 5, value));
}
