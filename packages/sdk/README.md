# @hando/sdk

**Give any AI agent a spending limit it never knows.** The owner seals a ceiling and a supplier allowlist with Fhish (FHE) on QoreChain. The agent gets three tools: `request_quote`, `request_discount` and `place_order`. The mandate compares the price with the ceiling on chain. No tool takes, stores or returns the ceiling. Every tool call and supplier reply is signed with ML-DSA-87.

```sh
npm install https://github.com/nickthelegend/hando/releases/download/v0.1.0/hando-sdk-0.1.0.tgz
```

```js
import { handoTools, demoMarket, toAnthropicTools, runAnthropicToolUse } from "@hando/sdk";

const hando = handoTools({ market: demoMarket(), checkout }); // checkout = mandateCheckout({ client, mandate })
const tools = toAnthropicTools(hando);                        // or toOpenAITools / toVercelAITools / toLangChainTools
// in your agent loop:
const results = await runAnthropicToolUse(hando, response.content);
```

MCP: `npx hando-mcp` (see `examples/claude_desktop_config.json`). Owner side: `sealBudget({ mandate, ceiling, suppliers, allowedSuppliers })` returns the `configure` transaction for the owner to sign.

Full reference, adapters, MCP setup and trust assumptions: [docs/SDK.md](https://github.com/nickthelegend/hando/blob/main/docs/SDK.md). MIT · Copyright (c) 2026 Nivesh Gajengi.
