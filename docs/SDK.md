# Hando SDK

Give an agent three purchasing tools while the owner keeps the negotiation ceiling in a separate process. A supplier can put instructions in a quote. The agent can ask for a discount, but none of its tools can retrieve the ceiling.

## Install v0.1.0

Use Node 20.10 or later. The release is a GitHub tarball.

```sh
npm install https://github.com/nickthelegend/hando/releases/download/v0.1.0/hando-sdk-0.1.0.tgz
```

The [ten-line example](../README.md) prepares unsigned owner calldata using a public example ceiling and a fresh supplier market. It then requests a signed quote. To authorize real purchases, deploy a fresh mandate and use persistent supplier and agent identities.

## Owner process

1. Deploy a HandoMandate or JudgeDesk with the intended agent address and its ML-DSA-87 key hash. Use the funded public payout addresses and signing-key hashes of your suppliers.
2. Call `sealBudget({ mandate, ceiling, suppliers, allowedSuppliers })`. On Diana it reads the owner and executor, verifies pinned TFHE parameters and obtains a bound attestation for the ceiling and each membership bit. Keep the plaintext inputs on the owner machine.
3. Send the returned `to`, `data` and zero `value` from the named owner through an authorized EVM window. Wait for a successful transaction receipt. The default simulation catches an already configured mandate. With the v0.1.0 prefunded contracts, wrap enough backing tokens into the mandate before checkout.

## Agent process

```js
import { handoTools, mandateCheckout, dianaWindow, dianaSender } from "@hando/sdk";

const checkout = mandateCheckout({
  client, mandate,
  window: dianaWindow({ evmKeyFile, pqSeedFile }),
  send: dianaSender(client, maxFeeWei),
});
const hando = handoTools({ market, agentKeys, checkout });
```

Here `client` holds the agent's viem public client, wallet client and account. The signing host holds the keys. The model receives tool definitions and their results. Keep the owner credentials, ceiling and membership out of agent options and messages. `market` supplies signed quotes from the same roster that the owner configured.

| Tool | Result |
| --- | --- |
| `request_quote({ seller })` | Opening price and untrusted listing metadata |
| `request_discount({ seller })` | Final price after the opening quote |
| `place_order({ seller })` | The lowest collected final offer, submitted through the configured checkout |

`hando.execute` throws on invalid inputs. `hando.call` returns an error result for agent loops. Without a checkout, an order explicitly reports `not submitted`. A single-use HandoMandate returns `submitted` with an encrypted movement handle. JudgeDesk returns `paid` or `moved zero` after a matching committee callback, or `receipt pending` if the wait expires.

[An agent built with Hando](../examples/buyer-agent/) uses the public Anthropic adapter and signed tools. After Margin’s injected quote, Haiku asked for a discount and chose Ochre at 13. Diana recorded a plain QOR reservation and a separate indexed order. Committee receipt 33 confirmed payment. [Run and signed messages](proof/buyer-agent-diana.json) · [Paid receipt](https://explore.qore.network/tx/7928E26F934696EC85928D3C7E196C6379C8ACD15E1AA64D57CC678CF4152083)

## Adapters and MCP

Use the [Anthropic](../packages/sdk/examples/anthropic.mjs), [OpenAI](../packages/sdk/examples/openai.mjs), [LangChain](../packages/sdk/examples/langchain.mjs) or [Vercel AI](../packages/sdk/examples/vercel-ai.mjs) adapter. Each dispatches to the same three tools. For a deterministic buyer, `runLocalBuyer(hando)` collects all final prices and orders the cheapest.

Run `npx hando-mcp` for a stdio MCP server. The default market supports signed negotiations. To enable checkout, set `HANDO_MANDATE`, `HANDO_AGENT_KEY_FILE`, `HANDO_AGENT_PQ_SEED_FILE`, `HANDO_PAYEES` and `HANDO_SUPPLIER_SEED_FILES` on the signing host. The two lists are comma-separated in market order. [MCP client configuration](../packages/sdk/examples/claude_desktop_config.json)

## What the evidence establishes

On the isolated Fhish chain, Claude Haiku ordered from approved Ochre at 16 units and the committee confirmed payment. A separate 14-unit order to denied Margin moved zero. Each transcript has 13 signed events. Diana independently checked two 13-message sessions with its PQ precompile. [Haiku receipts](proof/sdk-devchain-haiku.json) · [Signed sessions](proof/sdk-sessions/) · [Diana precompile and ingress checks](proof/sdk-live.json)

On Diana one operator administers the committee. Input validity uses classical pairing-based proofs. A public quote plus the committee's zero bit discloses the paid amount. [Trust model](OPERATOR-VIEW.md)

## Native spending on Diana (repository source)

Build the SDK from this checkout to use `nativeCap`. The v0.1.0 tarball predates this option. Deploy a NativeJudgeDesk with the agent address and ML-DSA key hash. Give `sealBudget` a `nativeCap` with `perOrderUqor`, `dailyUqor`, `expiryUnix` and the agent’s EIP-191 possession proof. It returns the unsigned EVM configuration plus `nativeMessages`. The canonical owner signs the native messages together. QoreChain replaces account-wide rules on update, so use a dedicated account. Replacing a previous inactive rule requires explicit opt-in.

On the signing host pass `native: { relayer, authenticator, submit }` alongside the agent’s EVM window and sender in `mandateCheckout`. The native relayer submits the linked key’s authorization and pays its fee. The native rule caps the quote’s backing. The EVM settlement consumes that reservation only for the same signed quote and evaluates the FHE policy. If settlement fails and the quote expires, anyone can call `refundExpired(offer)` to return the unused backing to the owner. Denied supplier payments stay in the mandate as reclaimable confidential tokens. [Contract](../src/NativeJudgeDesk.sol) · [Diana rule, rejection and revocation](proof/native-spending-rule/)

For a fresh contract on Diana, the owner can use `dianaCreationWindow({ account, evmKeyFile, pqSeedFile, maxFeeUqor })` from the checked-out SDK to authorize one creation transaction. Use `dianaWindow` with the deployed mandate for configuration and order submission.
