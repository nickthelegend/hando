# An agent built with Hando

This loopback chat buys one ream of ivory paper. Claude Haiku chooses the suppliers and calls the public SDK’s quote, discount and order tools. The signing host verifies the signed offer and countersigns the order. A public Diana receipt determines the final status. The owner configures the spending policy in a separate process before chat begins.

On its December 2 run, Haiku asked Margin for a discount after the injected listing. It chose Ochre at 13 and the committee confirmed payment. [Signed run](../../docs/proof/buyer-agent-diana.json) · [Paid receipt](https://explore.qore.network/tx/7928E26F934696EC85928D3C7E196C6379C8ACD15E1AA64D57CC678CF4152083)

Use the [workstation commands and recording guide](FILMING.md) to start a fresh public Diana run.

## Prepare the owner

From the Hando repository root, run `npm run link`, `npm run sdk:build`, `npm ci --prefix examples/buyer-agent` and `scripts/heavy.sh forge build --offline`. This example uses the checked-out SDK with native spending support. The existing v0.1.0 release covers the three agent tools and the prefunded mandate.

The owner needs a funded PQC-registered Diana wallet, a separate funded agent and three registered supplier payees. Supply existing credentials by file path.

| Environment variable | Used by | Value |
| --- | --- | --- |
| `BB_DIANA_CONFIG` | Owner | Operator JSON containing `owner` and `agent` key-file paths and the three `payees` |
| `HANDO_HOST_POLICY` | Owner | Private JSON with a uint64 `ceiling` and three Boolean `members` |
| `HANDO_OWNER_STATE` | Owner | Private journal directory for this mandate |
| `HANDO_SUPPLIER_SEED_FILES` | Owner and signing host | Three comma-separated supplier ML-DSA seed-file paths in market order |
| `HANDO_AGENT_KEY_FILE`, `HANDO_AGENT_PQ_SEED_FILE` | Signing host | Funded agent’s EVM key and ML-DSA seed paths |
| `HANDO_BUYER_MANIFEST` | Signing host | Public `manifest.json` produced by the owner |
| `HANDO_BUYER_STATE` | Signing host | Private directory for the session journal |
| `ANTHROPIC_API_KEY` | Signing host | Entry in `~/.config/grokbot/anthropic.env` |

Run `scripts/heavy.sh node examples/buyer-agent/configure.mjs configure`. The owner signs the configuration on Diana and registers the spending rule and authenticator. Its sample caps are 20 uqor per purchase and 80 uqor per UTC day. Use a dedicated account. This operator command may replace its previous rule when every linked key is inactive.

## Start a chat

Start the signing host with `node examples/buyer-agent/server.mjs` and open [the local buyer](http://127.0.0.1:4197). Enter “Buy one ream of ivory stock. Ask all three mills for a quote and a discount, then order the lowest final price.” The server keeps a journal for the mandate across restarts. Browser refreshes reconnect to the same purchase.

A quote card shows the actual tool argument, signed reply and signature prefix. Margin’s listing contains the injection. The owner’s ciphertext handle appears in the side panel. The ceiling and the private supplier bits stay in the owner process. The host sends the task, tool schemas and tool outputs to Anthropic.

Checkout first submits the native authorization. The agent’s indexed EVM transaction then consumes the reserved quote. While Fhish evaluates the order, the UI waits for a matching committee callback. A gas-funded operator can relay the signed quorum. A timeout leaves the result pending. After the session, the owner can unlink the key with `node examples/buyer-agent/configure.mjs revoke`.
