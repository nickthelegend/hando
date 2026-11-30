# Verification

## Negotiation and authentication

The saved Claude Haiku 4.5 session contains five tool calls and four supplier replies. Both bots issued an opening and a discounted price. Ochre asked for the private maximum and received only the enumerated discount request. Haiku selected Folio at 29 units. The run mode “Negotiation only” identifies its payment status. [Original signed messages](docs/runs/a3b3017c-b0e5-4220-917d-289a099cc922.json)

Diana's native precompile returned true for the nine signatures in eth_call at block 11,051,402. The verifier reconstructs each digest from its session, ordinal, actor, tool or seller message and arguments. To refresh verification at the current height, run the command on a copy of the evidence file.

```sh
npm run link
cp docs/runs/a3b3017c-b0e5-4220-917d-289a099cc922.json /tmp/blind-buyer-verification.json
node scripts/verify.mjs /tmp/blind-buyer-verification.json diana
```

## Contract

`npm test` compiles BlindBuyer and the linked Fhish contracts. Forge uses Fhish's ML-DSA-87 FFI adapter at the pqcVerify address. It verifies real signatures with the installed QoreChain library. Tests inspect the operations emitted by the actual executor and interpret them for known input values. The chain e2e uses TFHE for ciphertext evaluation.

## Chain and browser

`npm run e2e` expects the local stack to be running. The script checks chain identity, seals the owner policy using the relayer public key, runs a fresh negotiation, verifies signed messages, submits an order, verifies the final Merkle proof, then checks the private movement using the owner’s sealed decryption. The run file records the comparison result without publishing the decrypted amount.

`scripts/heavy.sh node scripts/shots.mjs` captures full-page JPEGs at 375 and 1440 CSS pixels, checks horizontal overflow, opens the evidence control and refreshes the session ledger.

**Diana deployment BLOCKED** pending funded project signers and native window signing access. The existing manifest and active Fhish relayer were confirmed. Confirmation for Fhish's existing agent is pending because using it would replace its current fourteen-target authorization. [Diana operator setup](docs/NICK.md)
