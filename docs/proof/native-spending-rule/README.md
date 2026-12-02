# Diana native spending rule

The PQC owner signed a spending rule and linked the agent's existing EVM key in one hybrid transaction. Diana read back 20 uqor per execution, 80 uqor per UTC day, one permitted calldata selector and a time-limited `evm` permission. One quoted token unit has 1 uqor of native backing. The owner and gas relayer are separate accounts. [Registration](https://explore.qore.network/tx/68C78AF7CEB458E3D9F15D52700C88738B3B4B10F8BD4DEB559FF7D4942F59AD) · [Rule readback](rules.json)

| Request | What Diana actually recorded |
| --- | --- |
| In bounds, Ochre Press, 16 units | The native execution succeeded and the contract created an encrypted movement plus oracle request 32. Payment awaits its committee callback. [Order](https://explore.qore.network/tx/CCFA6F81309140A5645312A31095D9ACAFD2E3154333C6A4AE16857D40404DC2) |
| Over cap, Folio Mill, 47 units | The outer envelope has code 0. The inner response has `success=false`. Its failure event says `per-tx limit 20uqor exceeded (attempted 47): spending limit exceeded`. [Rejected execution](https://explore.qore.network/tx/7AD620BF01F30DB3A1D7C644A34005F52FD9A2530CD1A36BE90910095D751F7B) |
| After revocation | The owner revoked the authenticator. A fresh signed purchase then failed with `abstractaccount/10` and `linked key is unbound or revoked`. [Revoke](https://explore.qore.network/tx/DDE562CC19AB5CBC9F3C365EC63B308858D9DDCA66A07C8F33B6B0E83D266F4F) · [Rejected purchase](https://explore.qore.network/tx/017C424301D11401DD129722AFF972DF11DE2ECEB4DB8445E81EB58B1050FE22) |

Run `npm run sdk:native` for a read-only integration test or `node scripts/verify-native-spending.mjs` for the hashes, error and current callback status. The JSON files with the transaction names are complete native REST responses. The first over-cap submission underprovisioned envelope gas and failed before reaching the spending rule. The 47-unit transaction above reached the rule. [Earlier gas refusal](https://explore.qore.network/tx/1A8E78D94FCE61DF5A235BD48139EFF6C17419D43552035A2E08B1C2AEE964FD)

The initial deployment executed FHE inside `MsgExecuteEVM`. Diana stored the executor accumulator updates but returned zero Ethereum logs at block 11,142,836. At block 11,143,072, oracle request 32 was unfulfilled and the gateway returned HTTP 404 for the movement. Run `node scripts/verify-native-operations.mjs` to reconstruct all 15 operations from the actual calldata, inputs and preceding state. The verifier checks every accumulator transition and result sequence on Diana. [Accumulator witness](operations.json)

The SDK checkout now reserves the signed quote's exact backing using `MsgExecuteEVM` and settles through an indexed EVM transaction. Both transactions bind to the same quote digest. An expired, unused reservation can be refunded to the canonical owner. The public cap measures gross backing reserved by the linked key. FHE decides how much the supplier receives. After a denied order the backing stays in the mandate as confidential tokens and the owner may reclaim it.

The pinned Linux evaluator recomputed sequences 1792–1806 using the archived ciphertexts and the published evaluation key. Each output file matched its SHA3-256 digest. These are local evaluation results. The public oracle remains the authority for the payment outcome. [Evaluator fingerprints, inputs and output digests](evaluation.json)
