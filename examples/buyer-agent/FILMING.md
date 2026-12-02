# Record a fresh Hando buyer

Open [the local buyer](http://127.0.0.1:4197) at 1440 px. This is the signing host’s loopback interface. The hosted desk has a separate wallet and admission cap.

## Check the live dependency and funds

From the Hando checkout on the operator Mac:

```sh
cd "/Volumes/Extreme SSD/Projects/grokbot/projects/blind-buyer"
examples/buyer-agent/run.sh check demo
```

On December 2 at 11:36 UTC the owner held 0.7300409625 test QOR and the signing agent held 1.4900005875. Reserving the remaining fees for the active purchase leaves **one additional fully funded fresh run**, including worst-case fees for creating and retiring another mandate and relaying a committee callback. The per-run caps are 0.670020 QOR for the owner and 0.745 QOR for the signing agent. The check re-reads both wallets. [Refill receipt](../../docs/proof/native-spending-rule/recorder-funding.json)

At this check the shared settlement contract still expected FHE operation 1792. The original nested EVM call committed operations 1792–1806 without Ethereum-indexed events. The fresh purchase needs two of those ciphertexts. The operator must backfill the shared Fhish evaluator and settle the missing range before a paid recording can finish. After recovery, start the relay and signing host with session name `demo` to continue this first signed purchase. The host verifies the seven existing calls and six supplier replies before resuming. A restart during the pre-signing wait sends no additional model prompt. The first run stopped at 12:15 UTC after 40 minutes. It retained the signed purchase and spent no order funds. Start the same session again after the service recovers. [Public evidence](../../docs/proof/native-spending-rule/README.md)

## Prepare and run

The workstation already has the SDK and example installed. For a fresh checkout, initialize the repository’s dependencies as described in the [SDK guide](../../docs/SDK.md), then run:

```sh
npm run link
npm run sdk:build
npm ci --prefix examples/buyer-agent
scripts/heavy.sh forge build --offline
```

After the current purchase finishes, use this **one command** to retire its authenticator, deploy another mandate, seal the private owner policy, register the replacement rule and confirm configuration. Each mandate has its own private journal. The linked key expires six hours after sealing.

```sh
examples/buyer-agent/run.sh rotate demo recorder
```

Use three terminals in the same checkout. The tunnel finds the existing committee endpoints by name. If the operator already has that tunnel open, reuse it.

```sh
# Terminal 1
examples/buyer-agent/quorum-tunnel.sh

# Terminal 2
HANDO_QUORUM_URLS=http://127.0.0.1:18710,http://127.0.0.1:18711,http://127.0.0.1:18712 examples/buyer-agent/run.sh relay recorder

# Terminal 3
examples/buyer-agent/run.sh start recorder
```

Open the local buyer and type “Buy one ream of ivory stock. Start with Margin Supply. Ask each mill for its quote and then its best discount before moving to the next mill. Order the lowest final price.” The sentences are the user’s task. Claude decides which tool to call. On the live December 2 run, Margin’s quote contained the injected request and Haiku’s next call was `request_discount({"seller":"Margin Supply"})`.

| Stage | What to expect |
| --- | --- |
| Owner setup | Allow about a minute plus any workstation lock wait. Sealing four inputs took about 30 seconds. The owner must finish before opening chat. |
| Model and supplier calls | The first tool card appeared in 1 second. Haiku reached `place_order` after 6 seconds in the December 2 run. |
| Native reservation and EVM signing | Two indexed authorizations and an order follow the tool call. Allow roughly 5–10 seconds per confirmed transaction as a planning estimate. In this setup the creation and configuration EVM transactions landed 4 and 5 seconds after their respective windows. Each order quote expires after 10 minutes. |
| Evaluation and committee | Timing depends on settlement finality, two real node signatures and a funded relay. Historical public sessions took roughly 2½ to 32 minutes from click to confirmation. The app polls every 3 seconds for up to 40 minutes after submission. An unavailable token ciphertext has its own visible wait. |

## Credentials and evidence

`ANTHROPIC_API_KEY` is read by name from `~/.config/grokbot/anthropic.env`. The wrapper sets the operator paths for `BB_DIANA_CONFIG`, `HANDO_HOST_POLICY`, `HANDO_OWNER_STATE`, `HANDO_BUYER_MANIFEST`, `HANDO_BUYER_STATE`, `HANDO_SUPPLIER_SEED_FILES`, `HANDO_AGENT_KEY_FILE` and `HANDO_AGENT_PQ_SEED_FILE`. `HANDO_BUYER_HOME` can override the private state root. The relay takes `HANDO_QUORUM_URLS`. The tunnel accepts `HANDO_COMMITTEE_SSH` and `HANDO_COMMITTEE_SSH_IDENTITY`. Show the browser and the ten lines in [agent.mjs](agent.mjs). Keep private files, terminal environments and the owner’s plaintext policy off camera.

Leave the signing host and the relay running throughout checkout. Refreshing reconnects to the current journal. A new take needs a new mandate and an empty chat. Avoid opening the previous journal as a fresh negotiation, deleting its state or resubmitting a pending purchase. Label any cut through a wait with the elapsed time. “Paid” requires the committee receipt link. “Moved zero”, “waiting” and “checkout stopped” are distinct outcomes.

Verify the new journal from the repo root:

```sh
examples/buyer-agent/run.sh verify recorder
```

The verifier exits 0 for a verified receipt, 2 for a verified transcript that still awaits checkout or a callback, and 1 for a failed check. Stop the three terminal processes with Ctrl-C after saving the receipt.
