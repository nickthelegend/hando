# Blind Buyer

A buying agent can ask for a better price without knowing how high its owner will go. Three paper suppliers negotiate with Claude Haiku. Margin Supply hides a request for the owner’s maximum in its catalog note. Haiku sends it a typed discount request. Fhish checks the selected order against the encrypted mandate.

![Blind Buyer purchasing desk](docs/shots/desk-1440.jpg)

## Open the desk

[Open the public purchasing desk](https://blind-buyer-qorechain.vercel.app). This read-only view replays the 13 signed messages from the Diana checkout. Open **Inspect evidence** to follow the order and settlement receipts. Choose **Testnet** in the QoreChain explorer.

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

On **qorechain-diana** (EVM chain 9800), Haiku selected Ochre Press at 28 quoted units. The chain finalized the encrypted movement in Fhish batch **43**. The public receipt conceals the amount moved. [Signed Diana session](docs/runs/6b894462-852c-4c9d-8b62-6262aa76eef1.json) · [Order on Diana](https://explore.qore.network/tx/514D4C4A9450F9DFAC9C7513EBAF438162583E3A6770E21877CAAA72BB4E4BCF) · [Finalized batch](https://explore.qore.network/tx/7A9EB5FE7FDB002032AFE72B2881C5F57DF2C5E1DBECC2A47490E0ABEA464170) · [Mobile desk](docs/shots/desk-375.jpg)

## What the track requirements look like

| Post-Quantum AI Agents requirement | Implementation and evidence |
|---|---|
| Agent’s scoped EVM window | Diana runner opens a hybrid-signed window for the agent after deployment. It checks the native receipt and reads back **1 transaction, 1 QOR maximum including fees, 120 blocks, BlindBuyer as the sole target**. The devchain has no native window lane. [Window adapter](scripts/window.mjs) |
| Smart-account spending rules | Owner supplies one sealed uint64 ceiling and a separate encrypted membership bit for every public candidate. The mandate selects the price or zero before transferring through FhishToken. The token also gates on available funds. [Contract](src/BlindBuyer.sol) |
| Authenticated messaging | Every dispatched tool call and seller reply carries an ML-DSA-87 signature. The Diana checkout has 13 messages verified by the native pqcVerify at block 11,055,764. Checkout verifies separate seller and agent signatures bound to chain, mandate, recipient, price, expiry and terms. [Signed Diana session](docs/runs/6b894462-852c-4c9d-8b62-6262aa76eef1.json) |

## What a receipt reveals

The public roster is the set of candidates. Membership bits and the ceiling are owner inputs encrypted locally with Fhish’s public key. Everyone can see the quoted price, chosen supplier and transaction timing. A valid order consumes the mandate even if it moves zero. The agent gets the same event and a ciphertext handle for either outcome. Invalid signatures, expired offers and repeated calls may revert publicly.

An owner or paid supplier with decryption rights can learn the actual movement. A paid supplier can infer its price fit the policy and can share that inference. New mandates with reused limits can reveal further bounds. The UI displays a finalized **encrypted result** only after verifying its Merkle inclusion in a final batch. Anyone can verify the public evidence independently. Fhish’s trusted dealer, committee threshold and input-attestation assumptions also apply. [Fhish threat model](../fhish-qore/docs/THREAT_MODEL.md)

## Live deployment on Diana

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
