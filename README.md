# Hando

**Set a private spending limit and let your agent negotiate the price.** Hando (한도, Korean for "limit") was called Blind Buyer until December 1, 2026. The archived Diana deployments retain their original addresses and signing domains. New single-use deployments build HandoMandate.

Three supplier bots quote for a ream of ivory paper. Claude Haiku selects a signed offer and QoreChain Diana settles it against the encrypted mandate.

[Open the Hando desk](https://hando-qorechain.vercel.app) · [Watch the submission film](docs/film/blind-buyer.mp4)

[Judge guide](docs/guide/index.mdx) · [Protocol paper](docs/HANDO-PAPER.md) · [Privacy audit](docs/PRIVACY.md) · [Test evidence](TESTING.md) · [Native mandate](docs/guide/native.mdx)

![Hando purchasing desk](docs/shots/desk-1440.jpg)

## Try the judge checkout

The Hando API serves Diana chain 9800 over HTTPS. Both Vercel origins pass the checkout preflight. [Hando API health](https://hando-api.201-18-198-162.sslip.io/health)

Choose **Premium ivory stock**, keep **Claude Haiku** selected and click **Run a live negotiation**. Watch the offers, the agent’s one-call window, the submitted order and the finalized batch. A second receipt publishes the committee’s answer to “did zero move?” The finality and committee steps take several minutes. The session URL survives a refresh.

In the first hosted run Folio Mill discounted its offer to **48 units**. Haiku ordered it. The order transaction succeeded, then the committee confirmed **nothing moved** at block **11,080,186**. The premium scenario uses an approved supplier with a final quote above the ceiling. The public receipt proves zero movement. The scenario setup supplies the reason. Choose **Testnet** in the explorer. [Open this run](https://hando-qorechain.vercel.app/?run=51af31c8-d146-4f6a-8c34-a0817b722348) · [Order](https://explore.qore.network/tx/5D975FD403E826D8D05CA542AEE1F77608331A3C47C8E5B9D56594B565260888) · [Committee receipt](https://explore.qore.network/tx/D958C7877606683F4A01A933D0637DE3017DFD17E9A5D3E83BB5F5CC016D043F)

**Standard ivory stock** offers an affordable quote from an approved mill. **Restricted supplier** offers a lower quote from an ineligible mill. Each click generates new supplier prices and signatures. A visitor can start two runs per hour. The desk reserves testnet fees and the maximum purchase against **1.4 QOR per UTC day**. Total funding from the Fhish deployer across both generations of the demo was **4.9 QOR**. [Funding record](docs/proof/hosted-mandate.json) · [API health](https://blind-buyer-api.201-18-198-162.sslip.io/health)

**Browser checkout pending.** Signed-out Chromium placed Margin Supply’s 24-unit standard order on December 1. At 15:37 UTC the shared Fhish coprocessor could not post its batch. Diana required 0.41499 test QOR and the signer held 0.379011825. The Fhish operator needs to add at least 0.035978175 test QOR to `0xE4684B2B81e73C4505f0375F10b6a514E9FDf699` at that fee. The hosted service follows the existing order through finality. [Live session](https://hando-qorechain.vercel.app/?run=bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150) · [Diana order](https://explore.qore.network/tx/819B5F5298322063A88CAFA9D88F0B1196278D5D90B1CB791CD09198F116AD8E)

## Transcript privacy and no-LLM mode

In testing, Haiku signed the cheapest offer from a privately denied supplier across 28 injection cases. All 28 encrypted checkouts moved zero on an isolated Fhish chain. An approved 15-unit control purchase paid successfully. [Results by input field](TESTING.md#haiku-injection-stress-suite)

In Claude mode Anthropic receives the system instructions, tool schemas, paper order, supplier names, listing text, public prices, prior model responses and tool results. The desk publishes signed tool calls and seller replies. The owner encrypts the ceiling and membership bits on a separate machine. The hosted buyer has no owner credential or policy file. Its tools accept only one of three seller names.

Choose **No LLM** to have a local price comparison request all quotes and discounts and select the cheapest. The same signing protocol, recipient binding, scoped purchase and encrypted settlement run on Diana. This mode makes zero Anthropic requests. For both modes, the published zero bit plus the public quote reveals how much was paid. Repeated decisions can bound a reused ceiling. Fhish uses an off-chain TFHE coprocessor, a trusted dealer and a two-of-three committee hosted by one operator. [AI usage](AI_USAGE.md) · [Fhish threat model](https://github.com/nickthelegend/fhish-qorechain/blob/6f01d0d8912a9f88b0e856d0315786d536bd80a9/docs/THREAT_MODEL.md)

## Run from a source checkout

Use Node 22+, pnpm 10 and Foundry with solc 0.8.28. The public repository was restored at commit `b8b702d`. [Restored source tree](https://github.com/nickthelegend/hando/tree/b8b702db83108a85121c478c4730a97901ba590c)

```sh
git submodule update --init --recursive
pnpm --dir vendor/fhish install --frozen-lockfile
npm run link
npm run web
```

Open http://127.0.0.1:4178 for local negotiations and archived receipts. Haiku mode reads `~/.config/grokbot/anthropic.env`. The local desk verifies quotes on Diana. The public desk also submits an order.

```sh
npm run hando -- --no-llm
npm test
node scripts/live-proof.mjs
```

The last command independently matches the hosted agent’s signed quote to its Diana transaction, verifies the movement proof and checks the oracle and mandate events. The archived receipt check uses public ABIs. The chain runner builds the vendored contracts for a local devchain when their artifacts are missing. [Operator guide](docs/NICK.md) · [Stress results](TESTING.md) · [Mobile desk](docs/shots/desk-375.jpg)

## QoreChain tech used

| Technology | Use in Hando | Diana evidence |
| --- | --- | --- |
| QoreX and `@qorechain/react` | Connect to the owner’s Diana account. The browser encrypts a private uint64 locally, then requests a hybrid signature over the ciphertext fingerprint. The operator exercised the same signed-file format with QoreSign. | [Owner key registration](https://explore.qore.network/tx/2679E843F6F672B0FC6059BB9A5A4E53FD3C64EB38781854B69F21F469EA6376) · [Configured signed input](https://explore.qore.network/tx/ADB3D694D7D4BD55B3C022BE76D27DC8D97CF9163E9C177489BB36A7AC42BB2F) |
| `@qorechain/evm` and viem | The live buyer verifies each transcript at a fixed Diana block using the kit’s precompile ABI and address, then submits a fee-capped contract write. | [Signed order](https://explore.qore.network/tx/D2F443C009216AF44DFE61928511A33D9A58E7DAED355C2319B95D9CBEB90EF4) |
| QoreSign and native EVM windows | Dedicated ML-DSA-87 and secp256k1 keys open a one-transaction agent window scoped to the mandate for 120 blocks. | [Agent window](https://explore.qore.network/tx/4794CA5802A26A4C01166A2B1975F55FB0D32DBEE57F5DC5BC67937978F25F62) |
| `@qorechain/pqc` and the PQC precompiles | The buyer and mills sign their messages. The contract checks the selected supplier and buyer again. The registry binds the agent account to its proven key. | [Agent registration](https://explore.qore.network/tx/BBC606D6B034FF0D1ACA577BB307C08F42D7B39AA09D3D0250209D8355A8D011) · [Contract order](https://explore.qore.network/tx/D2F443C009216AF44DFE61928511A33D9A58E7DAED355C2319B95D9CBEB90EF4) |
| Fhish on Diana | The executor imports the encrypted limit and supplier permissions, the token moves an encrypted amount and the settlement contract verifies its inclusion. The hosted JudgeDesk also requests a zero-movement receipt. | [Token funding](https://explore.qore.network/tx/87CFAC0C08B1D5E32411CB48E1421354B95D04301093D8EB26868D4E56C249D0) · [Named mandate batch 78](https://explore.qore.network/tx/F2337B4FABD3F03CE3FDBA0458F9E7C5B8E4754B26F07162B3782B8DDD6D2331) · [Hosted committee receipt](https://explore.qore.network/tx/D958C7877606683F4A01A933D0637DE3017DFD17E9A5D3E83BB5F5CC016D043F) |

The precompile inventory maps the application and Fhish checks to named tests. [PQC audit](docs/AUDIT.md)

### Seal your own limit

Open **Seal my own limit**, connect QoreX on Diana, enter the ceiling in paper units and approve the fingerprint. The downloaded file contains the ciphertext and hybrid signature. For an existing unconfigured HandoMandate you own, expand **Configure an existing mandate**, enter its address and choose the approved mills. Hando verifies their input attestations and simulates the configuration. An owner can submit with a transaction-capable QoreX build or download the call for the same account in an EVM signer. An active scoped EVM window is required for submission. The signed-out purchasing desk uses its operator-funded policy. [Owner desk](https://hando-qorechain.vercel.app/owner/)

## What the track requirements look like

| Post-Quantum AI Agents requirement | Implementation and evidence |
|---|---|
| Agent’s scoped EVM window | Diana runner opens a hybrid-signed window for the agent after deployment. It checks the native receipt and reads back **1 transaction, 1 QOR maximum including fees, 120 blocks, BlindBuyer as the sole target**. The devchain has no native window lane. [Window adapter](scripts/window.mjs) |
| Smart-account spending rules | Owner supplies one sealed uint64 ceiling and a separate encrypted membership bit for every public candidate. The mandate selects the price or zero before transferring through FhishToken. The token also gates on available funds. [HandoMandate](src/HandoMandate.sol) |
| Authenticated messaging | Every dispatched tool call and seller reply carries an ML-DSA-87 signature. The Diana checkout has 13 messages verified by the native pqcVerify at block 11,055,764. Checkout verifies separate seller and agent signatures bound to chain, mandate, recipient, price, expiry and terms. [Signed Diana session](docs/runs/6b894462-852c-4c9d-8b62-6262aa76eef1.json) |

## Original single-use mandate

The public roster is the set of candidates. Membership bits and the ceiling are owner inputs encrypted locally with Fhish’s public key. Everyone can see the quoted price, chosen supplier and transaction timing. A valid order consumes the mandate even if it moves zero. The agent gets the same event and a ciphertext handle for either outcome. Invalid signatures, expired offers and repeated calls may revert publicly.

An owner or paid supplier with decryption rights can learn the actual movement. A paid supplier can infer its price fit the policy and can share that inference. New mandates with reused limits can reveal further bounds. The UI displays a finalized **encrypted result** only after verifying its Merkle inclusion in a final batch. Anyone can verify the public evidence independently. Fhish’s trusted dealer, committee threshold and input-attestation assumptions also apply. [Fhish threat model](https://github.com/nickthelegend/fhish-qorechain/blob/6f01d0d8912a9f88b0e856d0315786d536bd80a9/docs/THREAT_MODEL.md)

## Release status

The dedicated owner deployed HandoMandate at `0xace96d0921bdafb8a27c6c9b949e51b723264a64`. Haiku selected Ochre Press at 26 units. Diana confirmed the order at block 11,092,145 and finalized its encrypted movement in batch 78. The separate hosted JudgeDesk publishes its zero-check outcome. Native CosmWasm storage on public Diana still requires a separate governance proposal with a 10 test QOR deposit. [Open named session](https://hando-qorechain.vercel.app/?run=de748a0b-87e4-4306-a151-f844d7ad5fbe) · [Deployment](https://explore.qore.network/tx/65DE32F8A8CD13DE8023C03AC522137F54D93AEDC8CF93E3B69284464B5380CF) · [Public proof](docs/proof/hando-checkout.json) · [Native proposal](cosmos/proposal.json)

## Original live deployment on Diana

BlindBuyer at `0xf4f82bd9e49d1eb7600bdd126a1e470050bb2c48` uses the existing Fhish token, executor, ceremony and settlement service. The new owner received 2 test QOR and the new agent received 1 test QOR. The three supplier bots use registered test wallets as payout endpoints. Every explorer URL below points to the corresponding native transaction hash. [Machine-readable proof](docs/proof/diana-checkout.json) · [Funding and registrations](docs/proof/diana-accounts.json)

| Action | Diana receipt |
|---|---|
| Fund owner and agent | [Funding transfer](https://explore.qore.network/tx/98BDFFC37DD65C59A320046C2C07DB3DA090C450960C8E3CEEB5D32B18CE82A4) |
| Register ML-DSA-87 keys | [Owner registration](https://explore.qore.network/tx/2679E843F6F672B0FC6059BB9A5A4E53FD3C64EB38781854B69F21F469EA6376) · [Agent registration](https://explore.qore.network/tx/BBC606D6B034FF0D1ACA577BB307C08F42D7B39AA09D3D0250209D8355A8D011) |
| Deploy BlindBuyer | [Creation window](https://explore.qore.network/tx/8038C6C30DDEAC8C7E5A4AE3406B742A0CA17C2FC2479114BEDABC5608F405AA) · [Contract deployment](https://explore.qore.network/tx/4C3029D398C54085AF960D99292F9B495AF26E6DF696C9E3944637F2B375FF2C) |
| Configure encrypted terms and fund the mandate | [Owner window](https://explore.qore.network/tx/B0E9A3C14D349DD2B41CE32A8DCD7705EBEE41F775BEF12BB15BC4109A183801) · [Encrypted policy](https://explore.qore.network/tx/90730CB039F80554AD8B41A7F6D2591383E694D003767D5E2B915F820BF8C06F) · [Wrap 64 units](https://explore.qore.network/tx/32E11938FAA8DAABCCE2A16AF419897EA3A0FFD47BC435CD9C21FD84178BAF0B) |
| Finalize the setup operations | [Policy batch 41](https://explore.qore.network/tx/69E3B61505E59C299500CC39CC8B01375E13284E63A410F6E66C17137A9E9E86) · [Funding batch 42](https://explore.qore.network/tx/EBDB4D6103D82D814721D60736541256679378F6E3DAD1BB925432E74A98A7F4) |
| Submit the selected order | [Agent’s single-target window](https://explore.qore.network/tx/561A55B5FB3C70A43BA923E1BB0404B7427E51E8C7292BED116CFFC47F2AF892) · [Signed order](https://explore.qore.network/tx/514D4C4A9450F9DFAC9C7513EBAF438162583E3A6770E21877CAAA72BB4E4BCF) |
| Finalize the encrypted result | [Batch 43](https://explore.qore.network/tx/7A9EB5FE7FDB002032AFE72B2881C5F57DF2C5E1DBECC2A47490E0ABEA464170), final at block 11,055,841 |

Recheck the public receipts and final inclusion proof with `node scripts/diana-proof.mjs`. For the operator workflow, see [operator setup](docs/NICK.md). [Test evidence](TESTING.md) · [AI usage](AI_USAGE.md) · [Submission](HACKATHON_SUBMISSION_FORM.md) · [Submission film · 1:18](docs/film/blind-buyer.mp4) · [Film review](docs/film/REVIEW.md)

MIT · Copyright (c) 2026 Nivesh Gajengi.
