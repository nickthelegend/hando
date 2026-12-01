# Operator handoff

## December 1 release handoff

- **Public source BLOCKED.** The public [Hando tree at 11:56 UTC](https://github.com/nickthelegend/hando/tree/42e97b14003ac01b94920aa5c9750a8724b34cca) contained only CI files. The project owner must reconcile the remote history and publish the intended source before a judge can reproduce the checkout from GitHub.
- The [Hando desk](https://hando-qorechain.vercel.app/) uses the [existing API](https://blind-buyer-api.201-18-198-162.sslip.io/health). The local Compose configuration serves both names from a single service so they share reservations. At 12:34 UTC the deployed API returned HTTP 404 for the Hando Vercel origin’s OPTIONS preflight and 204 for the older origin. A browser on the new desk cannot start a checkout until the local CORS allowlist reaches the VPS. The Hando API alias also needs the Traefik release and a valid certificate. Its TLS handshake failed during this check. Keep the existing persistent state and Compose project identity when releasing. The public desk builder selects the Hando API alias in its staged JavaScript. Verify TLS, CORS, API health and both aliases before deploying the staged desk.
- The single-use HandoMandate needs a funded operator-authorized Diana release. From a configured source checkout, use `scripts/heavy.sh scripts/run-diana.sh --hando`. This uses the hosted Fhish relayer, the existing signer paths, a new private journal in `.diana/hando-mandate/` and a distinct public proof in `docs/proof/hando-checkout.json`. An unflagged run retains the original journal. At block 11,085,314 the owner held 0.5933748 QOR and the original dedicated agent held 0.10958205 QOR. A read-only Diana estimate for the compiled HandoMandate creation at block 11,086,395 returned 1,063,641 gas, or 0.1196596125 QOR at 112.5 gwei. The archived checkout paid 0.16302195 QOR for its agent order and 0.021361 for its agent window, a combined 0.18438295. The current agent balance is 0.07480090 below that historical cost before allowing for gas variation. An owner-to-agent transfer would also incur a native fee. Configuration, wrapping and the two owner windows draw separately on the owner. Prior aggregate deployer debit was 4.949171 QOR. A signed public rollout and an additional transfer require the operator's authorization within the remaining cap.
- The [native proposal](../cosmos/proposal.json) embeds the exact Wasm that the [private validator](proof/native-validator.json) stored as code ID 2. Its SHA-256 is `ba46646af7e333937fcf7d4f667cbaab7d1426d9f867c69a8391243c0da8243f`. Fhish proposal 62 had already entered voting. Its submitted messages contain only the Fhish release. Hando needs a separate proposal and governance deposit of 10 test QOR. This deposit exceeds the remaining Hando funding allowance. [Fhish proposal](https://api-testnet.qore.host/cosmos/gov/v1/proposals/62) · [Cosmos governance messages](https://docs.cosmos.network/sdk/latest/modules/gov/README)

## Hosted judge service

Production uses Vercel for the desk and Traefik on the VPS for the API. The service root is `/opt/hk/blind-buyer`. The single Docker Compose replica runs as uid 1000 with a read-only root filesystem, a private persistent `state/` directory and a mode-600 `.env` mounted read-only. Only the Anthropic credential line from the approved local file belongs there. The owner and deployer credentials stay on the operator machine.

Redeploy from the repository root. The build reuses the installed Fhish runtime image. The archive and static frontend contain public files only.

```sh
git archive HEAD package.json agent scripts live web .dockerignore deploy docker-compose.yml |
  ssh -i ~/.ssh/hackathon_vps root@201.18.198.162 'cd /opt/hk/blind-buyer && tar xf -'
scp -i ~/.ssh/hackathon_vps vendor/fhish/deployments/diana.json root@201.18.198.162:/opt/hk/blind-buyer/diana.json
ssh -i ~/.ssh/hackathon_vps root@201.18.198.162 'cd /opt/hk/blind-buyer && flock /opt/hk/.build.lock docker compose up -d --build'
node scripts/build-public-desk.mjs
(cd dist/desk && vercel deploy --prod)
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
(cd vendor/fhish/packages/engine && cargo build --release)
(cd vendor/fhish/packages/contracts && forge build)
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

Provisioning generates local keys only on first use, checks prior funding and submits native registrations. The initial transfer from the Fhish deployer is 2 test QOR for the owner and 1 for the agent. The checkout resumes from its journal. Its creation window permits one deployment. Its second owner window permits two calls to the mandate and FhishToken. The agent window permits one call to the mandate, has a 1 QOR cap including fees, and lasts 120 blocks.

The runner first checks the published Diana gateway on port 8820. When it is offline, it starts Fhish’s installed coprocessor against the deployed executor and settlement contracts, reusing the existing ceremony by path. The evaluator writes into Hando’s private state directory. The three demo sellers use Fhish’s registered Alice, Bob and agent wallets as payout addresses in listing order. Their quote-signing keys are independent of these wallets. The new Hando agent only signs purchasing actions and the checkout order.

`BB_DIANA_CONFIG` identifies the operator config. Its owner entry contains `evmKeyFile`, `pqSeedFile` and `policyFile`. Its agent entry contains `evmKeyFile` and `pqSeedFile`. The three `payees` correspond to Folio Mill, Ochre Press and Margin Supply. The policy stores the ceiling in token units and one Boolean per payee. The demo wraps a fixed 64 units. Retain all credentials and journal state when resuming.

If Fhish’s shared gateway returns with an older ciphertext store, the operator can resubmit Hando’s four `.diana/*.sealed.json` request bodies through its standard `POST /input` endpoint. Compare the returned handles with the original checkout journal. These bodies contain encrypted inputs only.
