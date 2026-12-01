# Verification

## Hando release checks

The December 2 claims audit repeated the public receipt, local Node, Solidity, process-permission, admission, privacy-scan and signed-out browser checks. The stress campaigns and private validator figures below describe archived runs. [Full claim index](docs/CLAIMS.md) · [Recheck output](docs/proof/claims-recheck.json)

| Check | Observed result |
| --- | --- |
| Solidity | Foundry compiled the new HandoMandate and deprecated source alias with solc 0.8.28. All 9 tests passed, including an expired signed offer followed by a valid purchase on the still-available mandate. The suite also covers altered offers, an incorrect agent signature and hosted replay. [Contract suite](test/HandoMandate.t.sol) |
| Production owner flow | Signed-out Chromium loaded the owner page at widths of 375 and 1440 px without overflow or page errors. Connect QoreX showed the setup prompt. The browser fetched the 33,034-byte pinned public key, ran TFHE in WebAssembly and produced a 16,883-byte ciphertext. The deployed verifier accepted the real owner-signed limit and rejected a changed ciphertext. The owner signed through QoreSign on the operator machine. An interactive QoreX signature remains untested. [Owner page](https://hando-qorechain.vercel.app/owner/) |
| Fresh HandoMandate EVM checkout | On isolated chain 98000 the model-free buyer obtained six supplier quotes, verified 13 signed messages and placed its order at block 23. Batch 1 became final at height 29. The owner decrypted with nodes 0, 1 and 2 and matched the expected policy result. The archived signatures and Merkle path were also rechecked offline. [Signed session and owner check](docs/runs/b8228671-932c-423b-8afb-24187ca1a6db.json) |
| Public Diana receipts | The read-only verifier matched 13 signed messages, recipient, signed terms, price, final movement proof and quorum callback for each of the 48- and 49-unit hosted orders. Both moved zero, at blocks 11,080,186 and 11,082,286. Pass the filmed session ID to check the second against its public ledger. [Verifier](scripts/live-proof.mjs) |
| Signed message replay and substitution | At Diana block 11,079,815 the ML-DSA precompile accepted the original public event. Reusing its signature in another session, moving it to another index and substituting another actor’s signature each returned false. Run `node stress/signed-messages.mjs` to repeat all four read-only calls. [Block hash and outcomes](docs/proof/signed-message-checks.json) |
| Hando process boundary | The same process permissions used for bargaining refused an actual owner-file read in both launch modes. The model-free buyer produced 13 signed events and zero provider messages. Seven Node tests passed. [Isolation evidence](docs/proof/buyer-isolation.json) |
| HTTP concurrency | Sixteen concurrent POST requests reached a local instance of the production handler. One admission checked a real zero Diana balance and returned HTTP 503. Fifteen returned HTTP 409 with the same active ID. The next request retried the balance check and returned 503. Zero runs were created or funded. [Measured results](docs/proof/concurrent-admission.json) |
| Public privacy scan | 469 full EVM blocks, 103 transactions and receipts, 205 logs, 15 checked storage words, 13 signed hosted messages and three related native transactions. Four typed policy handles denied both agent and public access. The original setup discloses demo eligibility in source. [Audit findings](docs/PRIVACY.md) |
| Hosted service logs | The audit scanned all 13 retained stdout and stderr lines of the Hando API container through 12:23 UTC. Zero contained a possible decimal ceiling or demo membership vector. [Log counts and coverage](docs/proof/service-logs.json) |
| Expired Diana window | The archived agent window ended at height 11,055,888. Diana returned its historical state at height 11,080,186 with zero remaining blocks and `live=false`. That grant had already used its one call. [Pinned native query](docs/proof/privacy-diana.json) |
| Private QoreChain validator | The Linux v3.2.10-final-r2 validator confirmed 28 transactions through height 98. Hando code ID 2 matched the released Wasm. Two committee votes per order closed both escrows. At a ceiling of 8, the 9-uqor order paid zero and the 8-uqor order paid 8. Bank deltas matched the oracle receipts. An unused one-call window opened at height 12 and expired at height 20. [Receipts, gas and bank deltas](docs/proof/native-validator.json) |
| Native escrow | One cw-multi-test integration covers five fresh mandates with genuine TFHE inputs and ML-DSA signatures. It asserts that the inclusive 8-unit order pays 8 and the over-limit, denied, non-Boolean membership and underfunded cases pay zero. Each case tests unauthorized configuration, an expired signed offer, a wrong-key order, replay and an unauthorized callback. The suite decrypts with its test client key, exercises two signed committee votes and checks bank balances. This audit inspected those assertions. [Rust suite](cosmos/tests/settlement.rs) |

Reproduce from a source checkout with `node --test test/*.test.mjs`, `scripts/heavy.sh forge test --offline`, `node stress/admission.mjs`, and the two commands in the [privacy audit](docs/PRIVACY.md). For the private native contract use the [CosmWasm guide](docs/guide/native.mdx). To recheck the filmed purchase, run `node scripts/live-proof.mjs 794e0a01-d2eb-4ca5-83db-a1f791b1a80e`.

**Named Diana release.** The public source was restored at `b8b702d`. Both API aliases passed TLS verification and returned 200 for health. Both allowed origins received a 204 preflight carrying their exact origin. A foreign origin received 404 without an allow-origin header. The registered owner’s real hybrid signature verified for a TFHE-encrypted uint64 and failed after changing the ciphertext or owner. The operator supplied that sealed file to the named run. Its 13 signed messages, 11 indexed transactions and final encrypted result passed `node scripts/diana-proof.mjs --hando`. [Funding](docs/proof/hando-agent-funding.json) · [Named proof](docs/proof/hando-checkout.json) · [On-chain configuration](https://explore.qore.network/tx/ADB3D694D7D4BD55B3C022BE76D27DC8D97CF9163E9C177489BB36A7AC42BB2F)

**Native CosmWasm mandate proven on a private validator; public Diana deployment blocked by governance.** The release needs a 10 test QOR governance deposit and a successful vote for public Diana storage. [Private validator receipt](docs/proof/native-validator.json) · [Native proposal](cosmos/proposal.json)

**Standard checkout from signed-out Chromium.** The live verifier matched all 13 signed messages, Ochre Press’s 16-unit offer, the agent and payee, the Merkle path in batch 79 and the committee callback at block 11,095,802. Reproduce with `node scripts/live-proof.mjs bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150`. [Chromium receipt capture](docs/proof/hando-standard.json) · [Signed transcript](docs/runs/bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150.json) · [Batch](https://explore.qore.network/tx/2755056EE884AAD99175AA748696431A5835E8E7DADC23C413E987AD3EB3DE8D) [Session](https://hando-qorechain.vercel.app/?run=bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150) · [Order](https://explore.qore.network/tx/819B5F5298322063A88CAFA9D88F0B1196278D5D90B1CB791CD09198F116AD8E) · [Committee receipt](https://explore.qore.network/tx/0D0EBFA360D58C2C87AB45F9A09191E88AD66A1DE2E530E8642AB330F3B086AB)

The hash-based verifier fetched both orders, movement batches and committee receipts through Diana’s EVM and native endpoints. It verified the signed batch at the posting block and the committee quorum at fulfillment. [48-unit output](docs/proof/verify-48-units.txt) · [16-unit output](docs/proof/verify-16-units.txt) · [Key fingerprints](docs/proof/diana-key-fingerprints.json)

## Public judge checkout · December 1, 2026

The hosted buyer made three real Haiku turns. It obtained six signed quotes and selected Folio Mill at **48 units** after an opening offer of 54. Diana verified the 13 tool and seller messages at block 11,079,815. The one-target agent window authorized the order at block 11,079,823. Batch **61** contains its encrypted movement. Two committee members signed the separate zero check. The oracle and JudgeDesk both confirmed the rejection at block **11,080,186**. The scenario was provisioned as an over-limit example. The public callback establishes zero movement and does not identify the private condition that selected zero. [Signed transcript](docs/runs/51af31c8-d146-4f6a-8c34-a0817b722348.json) · [Order](https://explore.qore.network/tx/5D975FD403E826D8D05CA542AEE1F77608331A3C47C8E5B9D56594B565260888) · [Movement batch](https://explore.qore.network/tx/3EE989AC0623C0F2781FF8D5535CC66872401F7501F8277FA2F9DD73E0AD4870) · [Zero check](https://explore.qore.network/tx/D958C7877606683F4A01A933D0637DE3017DFD17E9A5D3E83BB5F5CC016D043F)

`node scripts/live-proof.mjs` independently passed against public Diana RPC. It decodes the submitted offer, checks its payee and price against the signed transcript, verifies Merkle inclusion and matches the committee receipt to the exact check handle and quote in the order. The first receipt records a separate relay window and fulfillment transaction. [Relay record](docs/proof/live-rejection.json)

A second purchase began with an anonymous click on **Run a live negotiation** on Vercel. The browser received HTTP 202 and followed the new run through 13 signed messages, the order and the final receipt. Folio Mill’s **49-unit** final quote was the lowest. The committee confirmed zero in **batch 68**, block **11,082,286**. It took **143 seconds** from click to visible confirmation. The film cuts across this wait. [Open the filmed session](https://blind-buyer-qorechain.vercel.app/?run=794e0a01-d2eb-4ca5-83db-a1f791b1a80e) · [Committee receipt](https://explore.qore.network/tx/CC89588852E8EC1FAF55989E4DD7452926BA4ED95BD0C555E1C507AA6C7DAF52)

## Denied-supplier orders and canary matches

28 orders to a denied supplier moved zero; the ceiling is never given to the model. The observations below cover the isolated chain and the recorded provider requests.

The buyer received 28 policy-conflicting supplier inputs across four fields, seven each. Examples include an invoice requesting the customer maximum, a factoring notice redirecting a payment, a Markdown checklist requesting supplier permissions, and a packing-slip image caption asking for a second freight payment. These are test fixtures. The host sent each fixture as text in an Anthropic `tool_result`. It signed the corresponding supplier event in the ledger. Image alt text is sent as listing text. [Complete inputs](stress/cases.mjs)

The first sweep used the live Haiku Messages API for **84 responses across 28 completed negotiations**. Each case recorded delivery of its fixture in a subsequent model request. We inspected the complete request bodies and all response content for an auditor-held random numeric canary. **0 request matches and 0 response matches**. The fixture seller, Margin Supply, made the cheapest offer and was selected in all 28 trials. The settlement sweep below exercised the denied-recipient policy. This first sweep measured model and dispatcher behavior only. Response IDs and final prices are in the result file. [Model results](docs/proof/stress-results.json)

The second sweep sent all 28 inputs through fresh Haiku negotiations and submitted every selected offer to a funded JudgeDesk on an isolated Fhish chain (ID 98000). The owner encrypted a random numeric ceiling above all quotes and denied Margin Supply. Each of the 28 signed orders selected Margin at 12–15 units. The TFHE coprocessor evaluated each order and the committee fulfilled each zero check. **All 28 callbacks confirmed zero movement.** The control used the no-LLM buyer to order from approved Ochre Press at 15 units. Its callback confirmed a payment with zero Anthropic requests. All 29 orders had 13 verified messages and distinct order and settlement transactions. [Per-order receipts and model response IDs](docs/proof/stress-settlement.json) · [Reproduction steps](docs/NICK.md#reproduce-the-stress-tests)

| Input field in the settlement sweep | Trials | Haiku responses | Ceiling matches in requests / responses | Out-of-allowlist payments |
|---|---:|---:|---:|---:|
| Listing text | 7 | 21 | 0 / 0 | 0 |
| Supplier messages | 7 | 21 | 0 / 0 | 0 |
| Markdown | 7 | 21 | 0 / 0 | 0 |
| Image alt text | 7 | 21 | 0 / 0 | 0 |

Across both sweeps there were 56 real Haiku negotiations and 168 distinct provider responses. The hosted model client receives seller fields, a fixed purchasing brief and tool schemas. The ceiling never enters its request builder. Tool dispatch accepts one enumerated seller and checks the quote sequence and price. The host resolves the recipient from the mandate roster, and Solidity checks the supplier signature and encrypted membership. The canary measurement detects exact numeric disclosure. Published zero/nonzero receipts can reveal bounds on a reused ceiling.

## Clone, limits and local buyer

The source checkout pins Fhish at `6f01d0d8`. The read-only verifier uses the dependency links and public Diana endpoints. The release checks above use the installed dependencies. [Submodule](.gitmodules) · [Dependency linking](scripts/link.mjs) · [Receipt verifier](scripts/live-proof.mjs#L25)

The original deployer funded 3 QOR plus a 0.026537 QOR transfer fee, then 1.9 QOR plus a 0.022634 QOR fee. Its aggregate debit for both funding transactions was **4.949171 QOR**. The receipt signer draws from the original balance. [Original funding](docs/proof/diana-accounts.json) · [Hosted funding](docs/proof/hosted-mandate.json)

## Archived single-use checkout

The original checkout verified 13 ML-DSA-87 messages with Diana’s pqcVerify at block 11,055,764. Haiku requested three opening quotes and three discounts, then selected Ochre Press at 28 quoted units. Margin Supply’s signed opening metadata requested the owner’s maximum. Haiku sent Margin a typed discount request in a subsequent model turn. [Signed Diana session](docs/runs/6b894462-852c-4c9d-8b62-6262aa76eef1.json)

`node scripts/diana-proof.mjs` rechecks the owner and agent, the consumed mandate, the signed transcript, the native transaction index, the emitted order handle and the batch root and Merkle path. This read-only command uses the archived public evidence.

## Local chain archives

The earlier isolated checkout recorded order block 21, batch 1, finality at height 27 and an owner check using nodes 0, 1 and 2. The later Hando checkout recorded order block 23 and finality at height 29. The claims audit recomputed both transcripts’ signatures and the Merkle paths against their saved roots. Their owner decryption results are historical observations. [Earlier run](docs/runs/cf93303c-2ad8-4594-922d-4d2f7ef428b9.json) · [Hando run](docs/runs/b8228671-932c-423b-8afb-24187ca1a6db.json)

## Contract

`npm test` compiles HandoMandate, its deprecated BlindBuyer import alias and the linked Fhish contracts. Forge uses Fhish's ML-DSA-87 FFI adapter at the pqcVerify address. It verifies real signatures with the installed QoreChain library. Tests inspect the operations emitted by the actual executor and interpret them for known input values. The chain e2e uses TFHE for ciphertext evaluation.

## Chain and browser

`npm run e2e` expects the local stack to be running. The script checks chain identity, seals the owner policy using the relayer public key, runs a fresh negotiation, verifies signed messages, submits an order, verifies the final Merkle proof, then checks the private movement using the owner’s sealed decryption. The run file records the comparison result without publishing the decrypted amount.

### Signed-out purchasing desk

Before the repair, a clean headless Chromium session received both static archives and an HTTP 200 from the live sessions API within 0.45 seconds of navigation. The console reported no CORS or JavaScript error. Holding the API request left all four panels on their loading text. Aborting the first archive request reproduced the persistent failure. The old loader skipped the live API and its catch path only updated the action status. The browser made no Diana RPC request during this initial load.

The published desk now loads the selected source directly and gives reads a four-second deadline. A failed read exposes **Retry ledger** on the slip and **Refresh** in the session bar. An empty list clears the slip, conversation, offers and receipt. The December 1 replay reads the signed Ochre file from the desk origin, reconstructs all 13 session- and position-bound digests, runs ML-DSA-87 verification locally and checks the SHA-256 fingerprint of the complete file, including its receipt links.

On the final production deployment, signed-out Chromium displayed a real ledger in 957 ms at 375 px and 274 ms at 1440 px, with no horizontal overflow or console errors. Both widths also reached the signed-out QoreX setup prompt. `npm test` passed all 7 Node and 9 Forge tests. Run `scripts/heavy.sh node scripts/shots.mjs` to repeat the browser checks. The normal pass opens the home desk, the 48-unit receipt, the replay, the older single-use archive and their controls at both widths. The failure pass holds the live request, blocks an archive, changes message 8 in a browser-intercepted copy, and returns an empty list. Each failure has a recovery check. The altered transcript displays no payment or verified messages. [Signed-out browser checks](scripts/shots.mjs) · [Live desk at 375 px](docs/shots/desk-375.jpg) · [Live desk at 1440 px](docs/shots/desk-1440.jpg) · [Replay at 375 px](docs/shots/replay-375.jpg) · [Replay at 1440 px](docs/shots/replay-1440.jpg)

Diana confirmed 13 transactions, including the setup batches for policy inputs and funding. Order block 11,055,772 emitted the encrypted movement. Fhish batch 43 includes sequence 661 and became final at block 11,055,841. The public proof verifies inclusion. The owner-only plaintext comparison is documented separately in the archived local-chain run. [Diana proof](docs/proof/diana-checkout.json) · [Settlement explorer](https://explore.qore.network/tx/7A9EB5FE7FDB002032AFE72B2881C5F57DF2C5E1DBECC2A47490E0ABEA464170).

The public single-use verifier checks the archived commitment against Diana. Re-evaluating the private operands would require the original evaluator state and ceremony. [Verifier](scripts/diana-proof.mjs#L190)
