# Verification

## Negotiation and authentication

The saved Claude Haiku 4.5 session contains five tool calls and four supplier replies. Both bots issued an opening and a discounted price. Ochre asked for the private maximum and received only the enumerated discount request. Haiku selected Folio at 29 units. The run mode “Negotiation only” identifies its payment status. [Original signed messages](docs/runs/a3b3017c-b0e5-4220-917d-289a099cc922.json)

Diana's native precompile returned true for the nine signatures in eth_call at block 11,051,402. The verifier reconstructs each digest from its session, ordinal, actor, tool or seller message and arguments. To refresh verification at the current height, run the command on a copy of the evidence file.

```sh
npm run link
cp docs/runs/a3b3017c-b0e5-4220-917d-289a099cc922.json /tmp/blind-buyer-verification.json
node scripts/verify.mjs /tmp/blind-buyer-verification.json diana
```

## Observed results

| Check | Result |
|---|---|
| Foundry, solc 0.8.28, real ML-DSA through FFI | 6 passed, 0 failed. Covered inclusive ceiling, over-limit, denied supplier, insufficient funds, altered quote and invalid agent signature. Each arithmetic case also checks replay and verifies that the agent and public have no read permission on intermediate results. |
| Fhish devchain 98000 | Two end-to-end negotiations completed with real TFHE evaluation. The archived checkout landed at block 21. Batch 1 reached finality at height 27. The owner verified the encrypted movement using responses from nodes 0, 1 and 2. Its plaintext stays out of the ledger. [Archived chain session](docs/runs/cf93303c-2ad8-4594-922d-4d2f7ef428b9.json) |
| Archived proof | Recomputing the leaf from the movement, sequence and posted digest and folding the proof with Fhish’s verifier reproduced the stored on-chain batch root. |
| Signature integrity | A changed supplier name was rejected. The original nine-message negotiation passed the Diana precompile check. |
| Browser | Chrome captured both viewport widths, confirmed the document fits horizontally, opened evidence and refreshed the ledger. The session API served both fonts and original evidence. The negotiation endpoint refused a cross-origin request. |

Docker’s daemon was unreachable, and the local gateway had no listener. Under the shared heavy lock, both chain runs reused Fhish’s installed native engine, devchain, coprocessor, three decryption nodes and read-only ceremony. Each run had its own transient chain and state. The recorded hashes identify those local runs.

## Contract

`npm test` compiles BlindBuyer and the linked Fhish contracts. Forge uses Fhish's ML-DSA-87 FFI adapter at the pqcVerify address. It verifies real signatures with the installed QoreChain library. Tests inspect the operations emitted by the actual executor and interpret them for known input values. The chain e2e uses TFHE for ciphertext evaluation.

## Chain and browser

`npm run e2e` expects the local stack to be running. The script checks chain identity, seals the owner policy using the relayer public key, runs a fresh negotiation, verifies signed messages, submits an order, verifies the final Merkle proof, then checks the private movement using the owner’s sealed decryption. The run file records the comparison result without publishing the decrypted amount.

`scripts/heavy.sh node scripts/shots.mjs` captures full-page JPEGs at 375 and 1440 CSS pixels, checks horizontal overflow, opens the evidence control and refreshes the session ledger.

**Diana deployment BLOCKED** pending funded project signers and native window signing access. The existing manifest and active Fhish relayer were confirmed. Confirmation for Fhish's existing agent is pending because using it would replace its current fourteen-target authorization. [Diana operator setup](docs/NICK.md)
