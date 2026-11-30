# Operator handoff

## Local

Use the already installed Fhish tree alongside this repository. Run `npm run link`. Heavy steps use `scripts/heavy.sh`, which takes the shared lock and checks the PID before releasing it. The chain runner builds the current BlindBuyer artifact under that same lock with the installed compiler. Run scripts from this repository root. Fhish’s existing compiled contracts and native engine must be available.

The default e2e uses the running devchain on 8645, gateway on 8701 and decryption nodes on 8710–8712. If the stack is down and the ports are free, `npm run e2e -- local --isolated` uses the installed Fhish devchain, engine and three nodes with temporary state in this repository. This mode reads the existing ceremony, including the three already-opened shares files. It closes its own services and removes its scratch directory. The local encrypted token and test purchases use devchain funds.

## Diana

The app has dedicated owner and agent signers. Each EVM and ML-DSA credential is read by path. Keep the ignored `.diana` directory private and backed up. It contains the funded accounts, private policy, signed checkout journal and the ciphertexts required by this checkout. The public [funding and registration record](proof/diana-accounts.json) identifies both accounts.

From the repository root, check an archived checkout using `node scripts/diana-proof.mjs`. This command needs only the public archive, Fhish dependency links, and Diana's EVM and native REST endpoints.

The live operator workflow is:

```sh
npm run link
node scripts/diana-accounts.mjs
scripts/heavy.sh scripts/run-diana.sh
```

Provisioning generates local keys only on first use, checks prior funding and submits native registrations. The initial transfer from the Fhish deployer is 2 test QOR for the owner and 1 for the agent. The checkout resumes from its journal. Its creation window permits one deployment. Its second owner window permits two calls to the mandate and FhishToken. The agent window permits one call to the mandate, has a 1 QOR cap including fees, and lasts 120 blocks.

The runner first checks the published Diana gateway on port 8820. When it is offline, it starts Fhish’s installed coprocessor against the deployed executor and settlement contracts, reusing the existing ceremony by path. The evaluator writes into Blind Buyer’s private state directory. The three demo sellers use Fhish’s registered Alice, Bob and agent wallets as payout addresses in listing order. Their quote-signing keys are independent of these wallets. The new Blind Buyer agent only signs purchasing actions and the checkout order.

`BB_DIANA_CONFIG` identifies the operator config. Its owner entry contains `evmKeyFile`, `pqSeedFile` and `policyFile`. Its agent entry contains `evmKeyFile` and `pqSeedFile`. The three `payees` correspond to Folio Mill, Ochre Press and Margin Supply. The policy stores the ceiling in token units and one Boolean per payee. The demo wraps a fixed 64 units. Retain all credentials and journal state when resuming.

If Fhish’s shared gateway returns with an older ciphertext store, the operator can resubmit Blind Buyer’s four `.diana/*.sealed.json` request bodies through its standard `POST /input` endpoint. Compare the returned handles with the original checkout journal. These bodies contain encrypted inputs only.
