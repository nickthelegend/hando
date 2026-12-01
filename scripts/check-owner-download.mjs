// Exercise the production form with real attestations. Only the final eth_call
// reads historical Diana state, one block before this public mandate was configured.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { decodeFunctionData, parseAbi, toFunctionSelector } from "viem";

export async function checkOwnerDownload(page) {
  const release = JSON.parse(await fs.readFile("docs/proof/hando-checkout.json", "utf8"));
  const hosted = JSON.parse(await fs.readFile("docs/proof/hosted-mandate.json", "utf8"));
  const abi = parseAbi(["function configure((bytes32 handle,bytes proof) limit,(address payee,bytes32 signingKeyHash,bytes32 member,bytes proof)[] candidates)"]);
  const selector = toFunctionSelector(abi[0]);
  const block = release.transactions.configuration.block - 1;
  let simulated;
  let attested = 0;
  page.on("response", r => { if (new URL(r.url()).pathname === "/owner/relay/input" && r.ok()) attested++; });
  await page.route("https://evm-testnet.qore.host/**", async route => {
    const request = route.request().postDataJSON();
    assert(["eth_chainId", "eth_call"].includes(request.method), "Expected a read-only RPC method");
    if (request.method === "eth_call" && request.params[0].data.startsWith(selector)) {
      simulated = request.params[0];
      assert.equal(simulated.to.toLowerCase(), release.contract.toLowerCase());
      assert.equal(request.params[1], "latest");
      request.params[1] = "0x" + block.toString(16);
      return route.continue({ postData: JSON.stringify(request) });
    }
    return route.continue();
  });
  await page.getByLabel("Mandate address").fill(release.contract);
  await page.getByLabel("Mandate ceiling in paper units").fill("20");
  await page.getByLabel("Ochre Press").check();
  await page.getByRole("button", { name: "Prepare configuration" }).click();
  await page.waitForFunction(() => !document.querySelector('input[name="mandate"]').disabled, undefined, {timeout: 180000});
  const status = await page.getByRole("status").innerText();
  assert.match(status, /accepted the configuration in simulation/, status.slice(0, 500));
  const link = page.getByRole("link", {name: "Download the unsigned configure transaction"});
  const downloading = page.waitForEvent("download");
  await link.click();
  const file = await downloading;
  assert.equal(file.suggestedFilename(), "hando-configure.json");
  const tx = JSON.parse(await fs.readFile(await file.path(), "utf8"));
  assert.deepEqual(Object.keys(tx).sort(), ["chainId", "data", "from", "to", "value"]);
  assert.equal(tx.chainId, 9800);
  assert.equal(tx.from.toLowerCase(), simulated.from.toLowerCase());
  assert.equal(tx.to.toLowerCase(), release.contract.toLowerCase());
  assert.equal(tx.value, "0x0");
  assert.equal(tx.data, simulated.data);
  const call = decodeFunctionData({abi, data: tx.data});
  assert.equal(call.functionName, "configure");
  assert.deepEqual(call.args[1].map(c => c.payee), hosted.payees);
  assert.equal(attested, 4);
  assert.equal(await page.getByLabel("Mandate ceiling in paper units").inputValue(), "");
  assert.equal(await page.getByRole("button", {name:"Sign configuration in QoreX"}).count(), 0);
  await page.getByLabel("Folio Mill").check();
  assert.equal(await link.count(), 0, "Editing the roster must invalidate the download");
  console.log("Owner download matched the exact Diana eth_call at block " + block + ", with four live input attestations.");
}
