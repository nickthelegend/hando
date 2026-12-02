# Record a fresh Hando buyer

Open [the local buyer](http://127.0.0.1:4197) at 1440 px. This is the signing host’s loopback interface. The hosted desk has a separate wallet and admission cap.

## Check the live dependency and funds

From the Hando checkout on the operator Mac:

```sh
cd "/Volumes/Extreme SSD/Projects/grokbot/projects/blind-buyer"
examples/buyer-agent/run.sh check demo
```

At 12:33 UTC on December 2, after the paid run, the owner held 0.7300279625 test QOR and the agent held 1.0851172375. This funds **one more complete fresh run**, allowing for retirement of the existing authenticator, configuration, up to 20 uqor for goods, and callback relay fees. The conservative per-run limits are 0.670020 QOR for the owner and 0.745 QOR for the agent. Re-run the balance check before recording. [Block 11,146,685 balance check](../../docs/proof/native-spending-rule/recorder-capacity.json)

The completed `demo` journal contains the actual December 2 negotiation, an initial 40-minute timeout during the shared outage, and a successful resumption after recovery. It paid Ochre 13. Start the recorder with a new session name and let Haiku negotiate again. [Committee receipt 33](https://explore.qore.network/tx/7928E26F934696EC85928D3C7E196C6379C8ACD15E1AA64D57CC678CF4152083)

## Prepare and run

The workstation already has the SDK and example installed. For a fresh checkout, initialize the repository’s dependencies as described in the [SDK guide](../../docs/SDK.md), then run:

```sh
npm run link
npm run sdk:build
npm ci --prefix examples/buyer-agent
scripts/heavy.sh forge build --offline
```

Use this **one command** to retire its authenticator, deploy another mandate, seal the private owner policy, register the replacement rule and confirm configuration. Each mandate has its own private journal. The linked key expires six hours after sealing.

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
| Native reservation and EVM signing | In the paid run Diana confirmed the native reservation in 3.3 seconds and the scoped EVM window in 3.5 seconds. The indexed order reached its committee wait 2.6 seconds after submission started. A signed order quote expires after 10 minutes. |
| Evaluation and committee | Receipt 33 took 121 seconds from the app’s “Waiting for the committee” stage. The screen showed “paid” about 136 seconds after the signing host resumed the purchase. Allow more time for Diana finality and two committee signatures. The app polls for up to 40 minutes. |

## Credentials and evidence

`ANTHROPIC_API_KEY` is read by name from `~/.config/grokbot/anthropic.env`. The wrapper sets the operator paths for `BB_DIANA_CONFIG`, `HANDO_HOST_POLICY`, `HANDO_OWNER_STATE`, `HANDO_BUYER_MANIFEST`, `HANDO_BUYER_STATE`, `HANDO_SUPPLIER_SEED_FILES`, `HANDO_AGENT_KEY_FILE` and `HANDO_AGENT_PQ_SEED_FILE`. `HANDO_BUYER_HOME` can override the private state root. The relay takes `HANDO_QUORUM_URLS`. The tunnel accepts `HANDO_COMMITTEE_SSH` and `HANDO_COMMITTEE_SSH_IDENTITY`. Show the browser and the ten lines in [agent.mjs](agent.mjs). Keep private files, terminal environments and the owner’s plaintext policy off camera.

Leave the signing host and the relay running throughout checkout. Refreshing reconnects to the current journal. A new take needs a new mandate and an empty chat. Avoid opening the previous journal as a fresh negotiation, deleting its state or resubmitting a pending purchase. Label any cut through a wait with the elapsed time. “Paid” requires the committee receipt link. “Moved zero”, “waiting” and “checkout stopped” are distinct outcomes.

Verify the new journal from the repo root:

```sh
examples/buyer-agent/run.sh verify recorder
```

The verifier exits 0 for a verified receipt, 2 for a verified transcript that still awaits checkout or a callback, and 1 for a failed check. Stop the three terminal processes with Ctrl-C after saving the receipt.
