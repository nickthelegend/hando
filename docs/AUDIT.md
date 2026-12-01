# Hando PQC call inventory

Diana EVM chain ID 9800 exposes `pqcVerify(bytes,bytes,bytes)` at `0x0000000000000000000000000000000000000a01` and `pqcKeyStatus(address)` at `0x0000000000000000000000000000000000000a02`. The tables cover Hando’s application, operator and test calls, and the Fhish Solidity library pinned at `6f01d0d8`. This is a source and test inventory. Independent QCAI Stage 1 and Stage 2 reports have not been supplied.

## Hando

| Caller | What it checks | Test or Diana evidence |
| --- | --- | --- |
| [HandoMandate.accept, supplier branch](../src/HandoMandate.sol) | The public key must match the payee’s pinned key hash. The ML-DSA-87 signature covers the offer domain, chain ID, mandate, payee, price, expiry and terms. | [testChangedPriceInvalidatesSignature and testInclusiveCeiling](../test/HandoMandate.t.sol) |
| [HandoMandate.accept, buyer branch](../src/HandoMandate.sol) | The sender and pinned agent signing key must match. The agent signs the order domain and offer digest. JudgeDesk inherits both checks. | [testSupplierCannotAuthorizeBuyerOrder, testExpiredSignedOfferLeavesMandateUsable and testHostedSessionReplayAndCallbackAuthority](../test/HandoMandate.t.sol) |
| [verifyMessages](../scripts/verify.mjs) | One block-pinned `pqcVerify` read per seller reply and buyer action. Recomputes the digest over the session ID, index, kind, actor, text and remaining event fields. The first key for each actor is pinned for the transcript. The checkout separately checks the selected signing keys against the mandate. | [Signed transcript verifier](../scripts/live-proof.mjs) and [Diana replay results](proof/signed-message-checks.json) |
| [Signed-message regression](../stress/signed-messages.mjs) | Four calls at the recorded block. The original signature verifies. Substituting a session ID, message index or another actor’s signature fails. | [Block 11,079,815 results](proof/signed-message-checks.json) |
| [Registration regression](../scripts/pqc-status.mjs) | Three historical calls to `pqcKeyStatus`. The owner and dedicated agent have algorithm 1, 2,592-byte keys and proven possession. The agent key matches the transcript. The zero address provides an unregistered control. The check decodes all four Diana fields, including possession. | [Block 11,055,764 results](proof/pqc-key-status.json) |

## Fhish contract calls

Hando’s Forge remapping uses the pinned [contract sources](https://github.com/nickthelegend/fhish-qorechain/tree/6f01d0d8912a9f88b0e856d0315786d536bd80a9/packages/contracts/src). The sibling Solidity distribution mirrors these sources. All the calls below pass through [PQC.sol](../vendor/fhish/packages/contracts/src/lib/PQC.sol). Its verifier checks the 2,592-byte public key and 4,627-byte signature lengths, uses a static call and requires a 32-byte answer. The key-status wrapper checks the ABI response and returns registration, algorithm, key and possession. [Primitive tests](../vendor/fhish/packages/contracts/test/Pqc.t.sol)

| Function | Precompile and purpose | Coverage in the pinned Fhish tests |
| --- | --- | --- |
| FhishExecutor.verifyInput | `pqcVerify` checks the coprocessor attestation over the handle, ciphertext digest, user and calling application. Hando uses it for its ceiling and supplier bits. | [test_inputWithAValidCoprocessorAttestationIsAccepted and test_inputSignedByAnotherKeyOrOverAnotherDigestIsRejected](../vendor/fhish/packages/contracts/test/Executor.t.sol) |
| FhishSettlement.postBatch | `pqcVerify` authenticates the coprocessor’s batch ID, sequence range, accumulated operations and result root. | [test_batchSignedWithMlDsa87SettlesAfterTheWindow and test_postBatchRejectsStrangersWrongKeysBadSignaturesAndBadLeaves](../vendor/fhish/packages/contracts/test/Settlement.t.sol) |
| FhishCommittee.verifyQuorum | One `pqcVerify` per participating node. Oracle fulfillment and settlement disputes use this path to check distinct committee members against the same digest. | [test_fulfilRefusesUnsettledForgedOrReplayedResults](../vendor/fhish/packages/contracts/test/ConfidentialQOR.t.sol) and [test_verdictsNeedTwoDistinctCommitteeNodesSigningThatExactRuling](../vendor/fhish/packages/contracts/test/Settlement.t.sol) |
| SealKeyRegistry.register, binding | `pqcVerify` authenticates the registered recipient’s ML-KEM and X25519 binding. | [test_registersAKemKeyBoundByAnMlDsaSignature and test_aBindingSignedForSomeoneElseIsRejected](../vendor/fhish/packages/contracts/test/SealKeyRegistry.t.sol) |
| SealKeyRegistry.register, chain identity | When chain-key enforcement is enabled, `pqcKeyStatus` requires a registered, possession-proven algorithm-1 key whose hash matches the supplied signing key. Hando reuses registered Diana payees. | [test_onQoreChainTheKeyMustBeTheAccountsRegisteredPqcKey](../vendor/fhish/packages/contracts/test/SealKeyRegistry.t.sol) |
| FhishDecryptionOracle.confirmDelivery | `pqcVerify` authenticates each private-delivery envelope. The hosted zero check uses the public fulfillment path above. | [testSingleReadAndDeliveryRequireMatchingRequestAndDistinctNodes](../vendor/fhish/packages/contracts/test/usecases/Token.t.sol) |
| BridgeEndpoint.deliver | The separate Fhish bridge example uses `pqcVerify` over a domain-bound bridge delivery. Hando’s checkout uses the token and settlement contracts. | [testDomainBoundDeliveryReplayAndPullRelease](../vendor/fhish/packages/contracts/test/usecases/Bridge.t.sol) |

### Direct calls in Fhish’s test and evidence tools

| Tool | Calls and assertions |
| --- | --- |
| [Devchain suite](../vendor/fhish/packages/devchain/test/devchain.test.mjs) | Calls both precompiles on the local EVM, checks signature and message/key substitution, and queries key status before and after proof-of-possession registration. Its opt-in live case exercises Diana’s verifier. |
| [Accounting fuzz test](../vendor/fhish/packages/contracts/test/production/Accounting.t.sol) | `testFuzz_signatureDomains` runs five digest checks covering a valid input and changes of owner, key, chain or batch signer. |
| [Node RPC suite](../vendor/fhish/packages/node/test/production/rpc.test.mjs) and [stack suite](../vendor/fhish/packages/node/test/production/stack.test.mjs) | The RPC suite encodes a key-status call to check gas accounting. The watchtower test verifies mined batch and input signatures, then changes the batch ID or input owner. |
| [Film payment verifier](../vendor/fhish/docs/film/tools/verify-payment.mjs), [batch audit](../vendor/fhish/scripts/privacy/attach.mjs), [chain audit](../vendor/fhish/scripts/privacy/chain.mjs) and [threshold audit](../vendor/fhish/scripts/privacy/threshold.mjs) | The evidence scripts call `pqcVerify` and assert their results for recorded payment inputs, coprocessor attestations and committee replies. The browser checkout does not invoke these tools. |

## Other signature checks

The owner wallet verifies its hybrid ADR-36 and ML-DSA-87 message using QoreSign and the native REST registry. The separate agent provisioning scripts use the same REST registry for registration status. The hosted receipt relay verifies node signatures off-chain before the oracle performs its on-chain quorum check. The native CosmWasm mandate uses Rust verification. [Owner file verification](../scripts/kits/owner-limit.mjs) · [Agent registration](../scripts/diana-accounts.mjs) · [Hosted registration](../live/identity.mjs) · [Receipt relay](../live/relay.mjs) · [Native mandate](../cosmos/src/lib.rs)

For independent reads, run `node stress/signed-messages.mjs`, `node scripts/pqc-status.mjs` and `node scripts/diana-proof.mjs` after `npm run link`. These reads send ordinary Diana calls with no state overrides. Run `npm test` for Hando’s contract and Node suites. [Test evidence](../TESTING.md)
