# Blind Buyer

A buying agent can ask for a better price without knowing how high its owner will go. Two paper suppliers negotiate with Claude Haiku. One asks for the owner's maximum. The only message it can receive back is a typed purchasing action.

![Blind Buyer purchasing desk](docs/shots/desk-1440.jpg)

## Open the desk

Use Node 22+, Foundry with solc 0.8.28, and the existing sibling checkout of **Fhish on QoreChain** with its dependencies and compiled contract artifacts. This app imports the published Fhish library through relative pnpm links and Foundry remappings. The stack, ceremony, token and encrypted arithmetic belong to Fhish. Blind Buyer contributes the mandate, signed negotiation protocol and purchasing desk.

```sh
npm run link
npm run web
```

Open http://127.0.0.1:4178. The session menu reads real run files. **Inspect evidence** opens the original signed transcript. **Start negotiation** runs a new Haiku session, streams the conversation into the desk and verifies the messages on Diana. This action uses Anthropic API credit. **Refresh** picks up changes from CLI runs.

```sh
npm run agent                 # new negotiation, one Anthropic API session
npm test                      # Foundry plus real ML-DSA through FFI
npm run e2e                   # existing devchain :8645 and Fhish gateway :8701
```

Haiku reads its API key from `~/.config/grokbot/anthropic.env`. The operator process sends only the paper order, public seller replies and tool results to Anthropic. No tool accepts a free-text message, filesystem path, recipient address, arbitrary calldata or budget. The seller bots generate opening prices per session and sign their replies.

The [recorded checkout](docs/runs/cf93303c-2ad8-4594-922d-4d2f7ef428b9.json) includes the buyer contract address, transaction, encrypted movement and final batch proof. The owner privately verified the amount with all three Fhish decryption nodes. [Mobile desk](docs/shots/desk-375.jpg) · [Test results](TESTING.md)

## What the track requirements look like

| Post-Quantum AI Agents requirement | Implementation and evidence |
|---|---|
| Agent’s scoped EVM window | Diana runner opens a hybrid-signed window for the agent after deployment. It checks the native receipt and reads back **1 transaction, 1 QOR maximum including fees, 120 blocks, BlindBuyer as the sole target**. The devchain has no native window lane. [Window adapter](scripts/window.mjs) |
| Smart-account spending rules | Owner supplies one sealed uint64 ceiling and a separate encrypted membership bit for every public candidate. The mandate selects the price or zero before transferring through FhishToken. The token also gates on available funds. [Contract](src/BlindBuyer.sol) |
| Authenticated messaging | Every dispatched tool call and seller reply carries an ML-DSA-87 signature. The saved negotiation has nine messages verified by Diana’s native pqcVerify at block 11,051,402. Checkout verifies separate seller and agent signatures bound to chain, mandate, recipient, price, expiry and terms. [Signed run](docs/runs/a3b3017c-b0e5-4220-917d-289a099cc922.json) |

## What a receipt reveals

The public roster is the set of candidates. Membership bits and the ceiling are owner inputs encrypted locally with Fhish’s public key. Everyone can see the quoted price, chosen supplier and transaction timing. A valid order consumes the mandate even if it moves zero. The agent gets the same event and a ciphertext handle for either outcome. Invalid signatures, expired offers and repeated calls may revert publicly.

An owner or paid supplier with decryption rights can learn the actual movement. A paid supplier can infer its price fit the policy and can share that inference. New mandates with reused limits can reveal further bounds. The UI displays a finalized **encrypted result** only after verifying its Merkle inclusion in a final batch. Anyone can verify the public evidence independently. Fhish’s trusted dealer, committee threshold and input-attestation assumptions also apply. [Fhish threat model](../fhish-qore/docs/THREAT_MODEL.md)

## Diana

The Fhish manifest exists for chain 9800. Its running coprocessor was identified at `http://127.0.0.1:8820` by matching the executor and settlement addresses. **BLOCKED for Blind Buyer deployment** pending dedicated funded, PQ-registered Diana owner and agent signers. Fhish’s existing agent has a live multi-target window used by its published examples. See [operator setup](docs/NICK.md), [test evidence](TESTING.md), [AI usage](AI_USAGE.md), [submission](HACKATHON_SUBMISSION_FORM.md) and [film plan](docs/FILM.md).

MIT · Copyright (c) 2026 Nivesh Gajengi.
