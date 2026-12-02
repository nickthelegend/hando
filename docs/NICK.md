# Operator handoff

The loopback buyer and its fresh mandate are ready on the operator workstation. Its first Haiku purchase stopped before native reservation after a 40-minute wait because Fhish returns HTTP 404 for the paper token’s supply and Ochre balance. The operator recovery needs sequences 1792–1806 and real committee processing for request 32. [Recorder commands, funds and times](../examples/buyer-agent/FILMING.md) · [Gateway and Diana readback](proof/native-spending-rule/checkout-index.json)


## December 2 public Diana run

**Judging balances.** At block 11,142,770 the hosted judge agent held 5.4617917 QOR and the relay held 3.30313455 QOR after the SDK allocation. [Allocation](proof/native-spending-rule/allocation.json) · [Balances](proof/native-spending-rule/setup.json)

The public desk submitted three denied Margin Supply orders. Batches 91–93 and committee checks 24–26 confirmed zero movement. The verified matrix also includes the December 1 premium and standard controls. **Fresh premium and standard orders are blocked until the December 3 00:00 UTC allowance reset.** The December 2 ledger reconciled 0.917628025 QOR and has 0.482371975 QOR left. Admission requires 0.5951 QOR, a shortfall of 0.112728025 QOR in daily capacity. Both controls returned HTTP 429. [Public Diana matrix](../README.md#public-diana-matrix) · [Admissions](proof/diana-matrix/admissions.json)

The hosted API was redeployed with its existing image, 256 MiB limit and read-only root. The first public desk order followed the original attested ceiling and Margin membership into the executor's order operations. The public Node ingress check independently verified a freshly proven input against the registered attestor. [Desk receipt](proof/diana-matrix/public-desk.json) · [Fresh input verification](proof/diana-input-ingress.json)

## December 1 release handoff

- The public source was restored at `b8b702d`. Fetch and compare `origin/main` to recognized commits before touching the remote. Stop on unfamiliar history. The existing fast-forward loop publishes reviewed local commits. [Restored tree](https://github.com/nickthelegend/hando/tree/b8b702db83108a85121c478c4730a97901ba590c)
- Both API aliases have valid independent Traefik TLS routes into the existing `blind-buyer` Compose service and state. Both exact Vercel origins receive a 204 preflight. The public desk uses the Hando alias. [Production](https://hando-qorechain.vercel.app/) · [Hando health](https://hando-api.201-18-198-162.sslip.io/health) · [Legacy health](https://blind-buyer-api.201-18-198-162.sslip.io/health)
- The owner transferred 0.11 test QOR to the dedicated agent, paying a 0.021106 QOR native fee. The funded HandoMandate consumed one signed order. Its encrypted movement was verified in final batch 78. Use `node scripts/diana-proof.mjs --hando` for a read-only recheck. The private journal is `.diana/hando-mandate/checkout.json`. [Transfer](proof/hando-agent-funding.json) · [Named checkout](proof/hando-checkout.json)
- For a historical checkout with a journaled input attestation, `owner.sealedLimitFile` accepts the original QoreX v1 download. A new public Diana configuration requires an owner-side mandate-bound proof. Use the configuration form or the Node runner with the private owner policy file. Keep the supplier membership array in `owner.policyFile`. The owner signer must match the wallet that signed the encrypted limit. The operator runner verifies the signature and pins the ciphertext fingerprint before opening a window. The named release used `.diana/hando-operator-config.json` and a QoreSign-generated file from the registered Hando owner. The owner page can also prepare a configuration from the mandate address and fresh private terms. It reads the owner from Diana, simulates the call, and exports the exact calldata and chain ID for an external signer. [Owner flow](../README.md#seal-your-own-limit)
- The [native proposal](../cosmos/proposal.json) embeds the exact Wasm that the [private validator receipt](proof/native-validator.json) stored as code ID 2. Its SHA-256 is `ba46646af7e333937fcf7d4f667cbaab7d1426d9f867c69a8391243c0da8243f`. Diana lists Fhish proposal 62 as rejected. Its store message contains the Fhish release. **Native CosmWasm mandate proven on a private validator; public Diana deployment blocked by governance.** Hando needs a separate governance proposal, a 10 test QOR minimum deposit and a successful vote. The released Hando Wasm checksum had no match among the 870 public code entries inspected on December 2 (IST). [Fhish proposal](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62) · [Cosmos governance messages](https://docs.cosmos.network/sdk/latest/modules/gov/README)

The standard public checkout settled after the Fhish operator posted batch 79. Haiku chose Ochre Press at 16 units. Check 22 recorded a nonzero payment. The original order recovered without a second submission. [Session](https://hando-qorechain.vercel.app/?run=bf1cbfcf-b1d3-4c11-9af8-b580fc8b7150) · [Order](https://explore.qore.network/tx/819B5F5298322063A88CAFA9D88F0B1196278D5D90B1CB791CD09198F116AD8E) · [Committee receipt](https://explore.qore.network/tx/0D0EBFA360D58C2C87AB45F9A09191E88AD66A1DE2E530E8642AB330F3B086AB)

Signed-out Chromium verified the live owner page at 375 and 1440 px, real browser encryption, and the signature checks for the signed limit used by the named HandoMandate. Testing a signing prompt inside an unlocked QoreX extension remains a manual check. [Release checks](../TESTING.md)

## Hosted judge service

Production uses Vercel for the desk and Traefik on the VPS for the API. The service root is `/opt/hk/blind-buyer`. The Compose manifest defines one API service with uid 1000, a read-only root filesystem, persistent `state/` and a read-only credential mount. Keep the host credential file mode 600. [Service configuration](../docker-compose.yml#L8) Only the Anthropic credential line from the approved local file belongs there. The owner and deployer credentials stay on the operator machine.

Redeploy the API JavaScript from the repository root using the installed image. Package the read-only application overlay on the workstation. Check that the hosted desk is idle before replacing the running service. The Compose command preserves its 256 MiB memory limit and persistent admissions and run journals.

```sh
git archive HEAD docker-compose.yml live scripts/diana-input.mjs |
  ssh -i ~/.ssh/hackathon_vps root@201.18.198.162 'cd /opt/hk/blind-buyer && tar xf -'
scripts/heavy.sh ssh -i ~/.ssh/hackathon_vps root@201.18.198.162 'cd /opt/hk/blind-buyer && docker compose up -d --no-build --pull never --wait api'
scripts/heavy.sh npm run build:desk
(cd dist/hando-desk && vercel link --yes --project hando-qorechain --scope nicolas-projects-f497bb7f && vercel deploy --prod --scope nicolas-projects-f497bb7f)
```

The hosted agent signs purchases. Its native window allows one call to JudgeDesk for 120 blocks. When necessary a separate receipt signer opens a one-call window on the Fhish oracle and submits two matching committee attestations. The server verifies the movement Merkle proof, oracle event and mandate callback before reporting a result. Restart recovery watches already-submitted orders without placing them again. Keep the volume, admission journal and run files together.

The original operator accounts received 3 QOR. The new buyer received 1.9 QOR directly. Of the original 3 QOR, 1.25 QOR was transferred to the receipt signer. The service has no deployer key or automatic refill. It reserves up to 0.5951 QOR across both signers per admitted checkout and reconciles the actual gas, native window fees and purchase after confirmation. An unresolved reservation counts across midnight. Infrastructure-wide Fhish evaluation and committee operations use the shared Fhish services. [Additional funding](https://explore.qore.network/tx/3665CDFFFD12000B264279C329AEA55A60E8020DC873C48C6726473EF56E2326) · [Receipt wallet transfer one](https://explore.qore.network/tx/7B97B43024D09611A9ABB72C761FABCCCD4E863619D696B5A79634FF217927A9) · [Receipt wallet transfer two](https://explore.qore.network/tx/CD394138DE7CB19FD6F6A8058773EED9C2C67BD92E59FB056A57922A9C9E3FEF)

The `deploy/` provisioning scripts were used once for this owned installation. A new hosted mandate requires an operator-supplied private policy at `.diana/host-policy.json` or the path in `HANDO_HOST_POLICY`. Supply a uint64 ceiling as a decimal string and a Boolean membership value for each payee, in roster order. The provisioner validates this file before opening a window. Keep it on the owner machine. Redeploys use the existing state and public mandate manifest. The model-free buyer is available in the public UI and via `npm run agent -- --no-llm`. [Hosted health](https://blind-buyer-api.201-18-198-162.sslip.io/health) · [First live receipt](proof/live-rejection.json)

## Local

Use `git clone --recursive`, then `pnpm --dir vendor/fhish install --frozen-lockfile` and `npm run link`. Heavy steps use `scripts/heavy.sh`, which takes the shared lock and checks the PID before releasing it. The chain runner builds HandoMandate and any missing Fhish artifacts under the heavy lock with the installed compiler. Run scripts from this repository root with the Fhish native engine available.

The default e2e uses the running devchain on 8645, gateway on 8701 and decryption nodes on 8710–8712. If the stack is down and the ports are free, `npm run e2e -- local --isolated` uses the installed Fhish devchain, engine and three nodes with temporary state in this repository. This mode reads the existing ceremony, including the three worker-specific sealed share bundles. It closes its own services and removes its scratch directory. The local encrypted token and test purchases use devchain funds.

## Reproduce the stress tests

`npm run stress` sends the 28 public fixtures through the real Haiku buyer and stores the response IDs and selected quotes. The audit compares each canary locally against the full request and response payloads. Anonymous readers can inspect the committed measurements without an API key.

For the encrypted settlement suite, build Fhish’s native engine and contract ABIs and provision an isolated **local** ceremony. The worker-specific bundles must match the installed engine. Use its existing ceremony if already initialized.

```sh
scripts/heavy.sh cargo build --release --manifest-path vendor/fhish/packages/engine/Cargo.toml
scripts/heavy.sh forge build --root vendor/fhish/packages/contracts
node vendor/fhish/packages/node/src/setup.mjs --network local
npm run stress:chain
```

The chain suite runs the buyer with the 28 fixtures against a funded mandate with sealed membership and a private random ceiling. The no-LLM positive control orders from an approved mill. The temporary chain ID is 98000. Results are keyed by session, quote, transaction and committee request.

## Archived single-use Diana checkout

The app has dedicated owner and agent signers. Each EVM and ML-DSA credential is read by path. Keep the ignored `.diana` directory private and backed up. It contains the funded accounts, private policy, signed checkout journal and the ciphertexts required by this checkout. The public [funding and registration record](proof/diana-accounts.json) identifies both accounts.

From the repository root, check an archived checkout using `node scripts/diana-proof.mjs`. This command needs only the public archive, Fhish dependency links, and Diana's EVM and native REST endpoints.

The live operator workflow is:

```sh
npm run link
node scripts/diana-accounts.mjs
scripts/heavy.sh scripts/run-diana.sh
```

Provisioning generates local keys only on first use, checks prior funding and submits native registrations. The initial transfer from the Fhish deployer is 2 test QOR for the owner and 1 for the agent. The checkout resumes from its journal. Its creation window permits one deployment. Its second owner window permits two calls to the mandate and FhishToken. The agent window permits one call to the mandate, has a 1 QOR maximum value, and lasts 120 blocks.

Both Diana runners default to the public HTTPS gateway. An override in `BB_RELAYER` must serve the published proof scheme and pinned encryption key and CRS. The three demo sellers use Fhish’s registered Alice, Bob and agent wallets as payout addresses in listing order. Their quote-signing keys are separate from the payee wallet keys. [Runner](../scripts/run-diana.sh#L10) The new Hando agent only signs purchasing actions and the checkout order.

`BB_DIANA_CONFIG` identifies the operator config. Its owner entry contains `evmKeyFile`, `pqSeedFile` and `policyFile`. Its agent entry contains `evmKeyFile` and `pqSeedFile`. The three `payees` correspond to Folio Mill, Ochre Press and Margin Supply. The policy stores the ceiling in token units and one Boolean per payee. The demo wraps a fixed 64 units. Retain all credentials and journal state when resuming.

If Fhish’s shared gateway returns with an older ciphertext store, the operator can resubmit Hando’s four `.diana/*.sealed.json` request bodies through its standard `POST /input` endpoint. Compare the returned handles with the original checkout journal. These bodies contain encrypted inputs only.
