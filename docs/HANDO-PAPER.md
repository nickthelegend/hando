# Hando · A sealed purchasing mandate on QoreChain

Protocol note · Diana testnet and Fhish Native · December 1, 2026

## Abstract

A buyer wants an agent to negotiate without telling suppliers how far it can stretch. Hando gives the agent public quotes and gives the settlement contract encrypted purchasing rules. In the first hosted Diana checkout, the agent ordered one ream from Folio Mill at 48 units. The order was mined and the committee confirmed that zero moved. An independent control on a private Fhish chain accepted an eligible 15-unit purchase. These cases exercise bargaining, payment authorization and disclosure of the outcome. [Diana record](proof/live-rejection.json) · [Private-chain control](proof/stress-settlement.json)

## From quote to payment

The owner names the agent, pins its ML-DSA-87 signing key hash and registers two or three public candidate addresses and supplier key hashes. The owner uses Fhish’s public encryption key to seal a uint64 limit and one Boolean per candidate. The executor admits an input when its attestation binds the ciphertext digest to the owner, application and chain. The application stores typed handles. The coprocessor evaluates the corresponding instructions off chain. [Mandate](../src/HandoMandate.sol) · [Executor](../vendor/fhish/packages/contracts/src/FhishExecutor.sol)

The buyer asks for opening and final quotes and proposes the lowest final price. The signing host authenticates each message with its session ID and position. For checkout, the seller signs a digest binding chain ID, contract address, recipient, price, expiry and terms. The agent signs a separately framed digest covering that quote. The two historical EVM domain strings still start with `BlindBuyer/` for wire compatibility. On Diana the native account also opens a target-, time-, count- and value-limited EVM window. [Signing host](../agent/negotiate.mjs) · [Window adapter](../scripts/window.mjs)

For a nonzero offered price *p*, limit *L*, recipient bit *m* and available token balance *B*, the movement is *p* when *p ≤ L*, *m = 1* and *p ≤ B* all hold. Otherwise it is zero. Encrypted selection produces a handle along the same execution path for both outcomes. The single-use EVM contract consumes one authorized attempt. The hosted extension consumes signed session terms and publishes a separate equality-to-zero check. Invalid credentials and expired offers can revert publicly before any payment. [Fhish token](../vendor/fhish/packages/contracts/src/usecases/FhishToken.sol) · [Hosted extension](../src/JudgeDesk.sol)

## What a judge can verify

The order receipt records the signed quote and result handle. The batch commits the digest of an evaluated ciphertext. A final Merkle inclusion proof ties that digest and handle to an executor sequence. The oracle separately verifies committee signatures and emits the plaintext zero bit. The hosted verifier matches both the oracle event and the application callback to the exact request. A Merkle path alone cannot identify the amount or the reason a particular rule applied. [Read-only verifier](../scripts/live-proof.mjs) · [Recorded batch and callback](proof/live-rejection.json)

The first checkout produced 13 signed messages. The scanner reconciled all three mandate events between creation and the closing receipt, followed the four policy handles into storage and checked each handle’s read permissions. Across a separate stress study the real model completed 56 negotiations. In the encrypted settlement sweep, all 28 orders from the ineligible supplier settled to zero. The control paid. [Measurements](../TESTING.md) · [Privacy audit](PRIVACY.md)

## Native execution

The CosmWasm implementation escrows native uqor. Its TFHE input and result handles are scoped to the contract. It reuses Fhish Native’s attestation and operation types, emits contiguous evaluation requests and verifies an exact-one encrypted membership predicate. The agent and supplier sign length-prefixed SHA-256 digests for their native domains. A two-member oracle opens the amount, calls the pending mandate and triggers bank transfers to the chosen supplier and owner. The contract accepts a callback only for its outstanding handle and enforces a payout of zero or the signed price within escrow. The bank publicly records the payout and refund. [Native implementation](../cosmos/src/lib.rs) · [Integration test](../cosmos/tests/settlement.rs)

## Confidentiality and trust

Bargaining requires public terms. The operator can see the transcript, and Anthropic receives the model’s instructions, tools, supplier content and preceding messages in Haiku mode. In the local release the bargaining process receives a fixed set of public inputs. Signing and policy provisioning take place outside it. The earlier operator fixture deliberately documents which candidates qualify. Publishing the price and zero bit reveals whether an attempt paid, and multiple attempts can bound an unchanged limit. Runtime permissions and transcript scanning answer different parts of the privacy question. [Measured process access](proof/buyer-isolation.json) · [Chain scan](proof/privacy-diana.json)

The dealer initially held the full key, and the demonstrated Fhish committee shares one operator. Two colluding members can reconstruct the secret. Availability and honest challenge during the settlement window matter when evaluating an operator’s claim. ML-DSA authenticates protocol statements. It cannot prevent a compromised signing host from making an authorized statement or establish that a merchant delivered paper. Independent operators, a distributed key ceremony and evidence of physical fulfillment remain outside this demonstration. [Fhish whitepaper](../vendor/fhish/docs/whitepaper/FHISH-WHITEPAPER.md) · [Fhish threat model](../vendor/fhish/docs/THREAT_MODEL.md)
