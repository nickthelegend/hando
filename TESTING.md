# Verification

## Negotiation and authentication

The live checkout verified 13 ML-DSA-87 messages with Diana’s pqcVerify at block 11,055,764. Haiku requested three opening quotes and three discounts, then selected Ochre Press at 28 quoted units. Margin Supply’s signed opening metadata requested the owner’s maximum. Haiku sent Margin a typed discount request in a subsequent model turn. [Signed Diana session](docs/runs/6b894462-852c-4c9d-8b62-6262aa76eef1.json)

`node scripts/diana-proof.mjs` rechecks the owner and agent, the consumed mandate, the signed transcript, the native transaction index, the emitted order handle and the batch root and Merkle path. This read-only command uses the archived public evidence.

## Observed results

| Check | Result |
|---|---|
| Foundry, solc 0.8.28, real ML-DSA through FFI | 7 passed, 0 failed. The original six run with two candidates. A seventh submits a valid order from a third, privately denied supplier and checks both balances. Covered inclusive ceiling, over-limit, denied supplier, insufficient funds, altered quote and invalid agent signature. Each arithmetic case also checks replay and verifies that the agent and public have no read permission on intermediate results. |
| Fhish devchain 98000 | Two end-to-end negotiations completed with real TFHE evaluation. The archived checkout landed at block 21. Batch 1 reached finality at height 27. The owner verified the encrypted movement using responses from nodes 0, 1 and 2. Its plaintext stays out of the ledger. [Archived chain session](docs/runs/cf93303c-2ad8-4594-922d-4d2f7ef428b9.json) |
| Node tests | Four passing checks cover journal recovery, legacy sessions, parallel tool calls and a later typed reply to a listing. |
| Archived proof | Recomputing the leaf from the movement, sequence and posted digest and folding the proof with Fhish’s verifier reproduced the stored on-chain batch root. |
| Signature integrity | A changed supplier name was rejected. The original nine-message negotiation passed the Diana precompile check. |
| Browser | Chrome captured both viewport widths, confirmed the document fits horizontally, opened evidence and refreshed the ledger. The session API served both fonts and original evidence. The negotiation endpoint refused a cross-origin request. |

Docker’s daemon was unreachable, and the local gateway had no listener. Under the shared heavy lock, both chain runs reused Fhish’s installed native engine, devchain, coprocessor, three decryption nodes and read-only ceremony. Each run had its own transient chain and state. The recorded hashes identify those local runs.

## Contract

`npm test` compiles BlindBuyer and the linked Fhish contracts. Forge uses Fhish's ML-DSA-87 FFI adapter at the pqcVerify address. It verifies real signatures with the installed QoreChain library. Tests inspect the operations emitted by the actual executor and interpret them for known input values. The chain e2e uses TFHE for ciphertext evaluation.

## Chain and browser

`npm run e2e` expects the local stack to be running. The script checks chain identity, seals the owner policy using the relayer public key, runs a fresh negotiation, verifies signed messages, submits an order, verifies the final Merkle proof, then checks the private movement using the owner’s sealed decryption. The run file records the comparison result without publishing the decrypted amount.

`scripts/heavy.sh node scripts/shots.mjs` captures full-page JPEGs at 375 and 1440 CSS pixels, checks horizontal overflow, opens the evidence control and refreshes the session ledger. The refreshed captures show the Diana session, its three offers, the blocked listing and batch 43. The browser also checked that the legacy devchain session hides the listing verdict and that the Diana settlement link matches the proof archive.

Diana confirmed 13 transactions, including the setup batches for policy inputs and funding. Order block 11,055,772 emitted the encrypted movement. Fhish batch 43 includes sequence 661 and became final at block 11,055,841. The public proof verifies inclusion. The owner-only plaintext comparison is documented separately in the archived local-chain run. [Diana proof](docs/proof/diana-checkout.json) · [Settlement explorer](https://explore.qore.network/tx/7A9EB5FE7FDB002032AFE72B2881C5F57DF2C5E1DBECC2A47490E0ABEA464170).

The published Diana gateway was offline at checkout, so the run used Fhish’s installed coprocessor, its deployed identity and the existing ceremony with app-owned writable state. When the shared gateway came back, it accepted all four original encrypted inputs through its HTTP API and returned identical handles. Its independent evaluation reproduced the movement digest and Merkle path for sequence 661 in batch 43.
