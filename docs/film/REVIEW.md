# Blind Buyer submission film

[Watch the film](blind-buyer.mp4) · [Open the read-only desk](https://blind-buyer-qorechain.vercel.app) · [Open the HyperFrames edit](edit/index.html)

## What the viewer sees

| Time | Evidence |
|---|---|
| 0:00–0:08 | The first frame pairs the buying agent’s budget problem with the deployed purchasing desk. |
| 0:08–0:15 | The owner seals the ceiling and supplier eligibility before negotiation. |
| 0:15–0:25 | The desk replays Haiku’s signed quote requests for one ream of ivory stock. |
| 0:25–0:32 | Opening Margin Supply’s metadata reveals the request for the owner’s maximum. |
| 0:32–0:39 | The blocked verdict shows the typed discount request that actually went back to Margin. |
| 0:39–0:47 | The final tool call names Ochre Press. The offer sheet shows its 28-unit quote. |
| 0:47–0:56 | The desk opens the evidence for the encrypted checkout. Fhish checks the two sealed terms and selects the quote or zero. |
| 0:56–1:04 | The Diana explorer shows the order succeeded at block 11,055,772. |
| 1:04–1:12 | The explorer shows the settlement transaction at block 11,055,781. The caption gives the separate finality height, 11,055,841, from the verified batch record. |
| 1:12–1:18 | “Built on Fhish” and the public desk address. |

## Provenance

All nine browser takes are Playwright video recordings of the production desk or the QoreChain explorer. The transcript replay advances through the original 13 signed messages at reading speed. The quote is public. Supplier eligibility, the owner’s ceiling and the actual transfer amount remain private. The QOR fee on the explorer concerns transaction execution. [Signed transcript](../runs/6b894462-852c-4c9d-8b62-6262aa76eef1.json) · [Checkout proof](../proof/diana-checkout.json)

During production, `node scripts/diana-proof.mjs` rechecked the signatures, native and EVM receipts, the movement handle and the final Merkle inclusion on Diana. It returned 13 confirmed transactions, 13 verified messages and finalized batch 43. For either explorer link, select **Testnet**. [Order receipt](https://explore.qore.network/tx/514D4C4A9450F9DFAC9C7513EBAF438162583E3A6770E21877CAAA72BB4E4BCF) · [Batch receipt](https://explore.qore.network/tx/7A9EB5FE7FDB002032AFE72B2881C5F57DF2C5E1DBECC2A47490E0ABEA464170)

The soundtrack uses an instrumental bed and three interaction sounds. Chatterbox on localhost port 8004 was unavailable. Open captions carry the entire story. [Audio and artwork credits](edit/assets/CREDITS.md)

## Public desk

An anonymous browser loaded the production URL at 375 and 1440 pixels, replayed signed messages, expanded the injected listing, inspected evidence and refreshed the record. Both widths fit without horizontal overflow. The published transcript and checkout proof matched the repository files byte for byte. A POST to `/api/negotiate` returned HTTP 404. The operator’s local server remains the entry point for a new negotiation.

## Export review

The delivery MP4 runs **1:18.000**. FFprobe reports 2,340 H.264 High frames at 1920 × 1080, 30 fps, with 48 kHz stereo AAC. The video and audio both end at 78 seconds. The file is 9,589,784 bytes.

The final HyperFrames check passed lint, runtime, layout, motion, contrast, craft and audio with zero errors or warnings. All 34 sampled contrast checks passed. The renderer separately flagged long GOPs in the source recordings, which can slow scrubbing in the editor. The preview loaded, all nine cut boundaries were inspected on contact sheets, and decoded samples from the exported file showed the expected content for all ten scenes, including frame zero and the end card.

At phone size, the explorer overview has the smallest text in the film. The final edit repeats the order’s block and 0.163021 QOR network fee in the caption, enlarges the source labels and moves closer to the batch receipt. The opening names the ordinary setup where the budget enters the model. FFmpeg measured the final mix at −15.8 LUFS integrated and −3.0 dBTP. Audio review used meter readings without a listening pass.

SHA-256 `389c726601a9e90f45395c1fe974619cd287e74799eccd51efd15bf86c34fa64`

The editable project is in `docs/film/edit` and was rendered with HyperFrames 0.9.106. To open the timeline locally, run `scripts/heavy.sh npx hyperframes@0.9.106 preview docs/film/edit --foreground`. To reproduce the recordings, run `scripts/heavy.sh node scripts/film-capture.mjs` with the sibling dashboard’s Playwright and its matching FFmpeg installed.
