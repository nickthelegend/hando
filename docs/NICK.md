# Operator handoff

## Local

Use the already installed Fhish tree alongside this repository. Run `npm run link`. Heavy steps use `scripts/heavy.sh`, which takes the shared lock and checks the PID before releasing it. The chain runner builds the current BlindBuyer artifact under that same lock with the installed compiler. Run scripts from this repository root. Fhish’s existing compiled contracts and native engine must be available.

The default e2e uses the running devchain on 8645, gateway on 8701 and decryption nodes on 8710–8712. If the stack is down and the ports are free, `npm run e2e -- local --isolated` uses the installed Fhish devchain, engine and three nodes with temporary state in this repository. This mode reads the existing ceremony, including the three already-opened shares files. It closes its own services and removes its scratch directory. The local encrypted token and test purchases use devchain funds.

## Diana

**BLOCKED** until Blind Buyer has funded, registered owner and agent accounts with accessible signing paths. Supply the EVM private key **file paths**, and registered ML-DSA-87 seed **file paths** for those same accounts. The two payout addresses need registered Fhish seal keys. The owner needs sufficient test QOR for deployment, configuration, wrapping and native fees. The agent needs gas for the scoped payment and native window. The runner uses the QoreSign package from Fhish’s install.

Set `BB_DIANA_CONFIG` to a private operator JSON file outside the repo with this shape. Values in angle brackets describe fields.

```json
{
  "owner": {
    "evmKeyFile": "<absolute path containing a 0x-prefixed private key>",
    "pqSeedFile": "<owner ML-DSA seed path>", "policyFile": "<private JSON path>"
  },
  "agent": {
    "evmKeyFile": "<agent key path>", "pqSeedFile": "<agent ML-DSA seed path>"
  },
  "payees": ["<Folio Mill EVM address>", "<Ochre Press EVM address>"]
}
```

The policy file holds `ceiling` as a decimal string in token units and `members` as two booleans in payee order. Keep it local. The demo wraps a fixed 64 native token units across policies. The owner can recover residual tokens using `reclaim` with an owner-attested uint64 input and a registered owner seal key.

Run `npm run e2e -- diana` with Fhish's existing Diana RPC, manifest and relayer. The script opens the owner's creation window, checks the receipt, configures the mandate, funds it and negotiates. Its agent window allows one call to the deployed mandate for 120 blocks, capped at 1 QOR including fees. A native window opening replaces the account’s previous window. Use accounts dedicated to this app.
