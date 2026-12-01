# Hando privacy audit

The signing host can authenticate the buyer’s selection without passing the bargaining worker the owner's maximum price. A supplier can still learn whether a sale went through. The judge desk publishes the selected supplier, quoted price and a committee-signed answer to “did zero move?” Together these reveal the amount paid. The original hosted provisioner also published the three demo membership choices and the range it used to choose the maximum. An observer can recover eligibility from local revision `81e3070`. The current provisioner takes those values from a private owner-supplied file. Existing deployments retain the historical disclosure. [Current provisioner](../deploy/mandate.mjs) · [Signed hosted session](runs/51af31c8-d146-4f6a-8c34-a0817b722348.json)

## What Diana revealed

The audit read all 469 EVM blocks from the hosted JudgeDesk creation at 11,079,718 through its first confirmed rejection at 11,080,186. It fetched every EVM transaction and receipt, including unrelated activity. An independent address-filtered log query matched all three mandate logs. Six transactions were attributable to creation, configuration, backing, purchase, batch publication and the check. The scanner also read the indexed native funding transaction and the two native windows used by this checkout. [Audit code](../scripts/privacy/audit.mjs) · [Pinned hashes, storage words and results](proof/privacy-diana.json)

| Surface | Inspected | Records containing a possible ceiling encoding | Records containing a possible membership sequence |
| --- | ---: | ---: | ---: |
| Whole EVM transactions | 103 | 54 | 5 |
| Whole EVM receipts | 103 | 76 | 6 |
| Transaction calldata | 103 | 34 | 5 |
| Event topics and data | 205 | 31 | 8 |
| Mandate storage words | 15 | 0 | 0 |
| Hosted signed transcript events | 13 | 0 | 0 |
| Native funding and window records | 3 | 3 | 0 |

The rows overlap. The scanner tests every possible ceiling in the published demo range, encoded as 8- and 32-byte integers in each byte order, and decimal tokens in structured fields. It also tests the published membership sequence as packed bytes, ABI words and a Boolean array. Counts describe possible matches anywhere in a record. Small integers also occur in prices, offsets, block metadata and signatures. Publishing counts for the entire range lets an outsider repeat the scan without a policy file or a way to identify the owner's exact choice. Positive controls exercise the encoding checks. [Scanner](../scripts/privacy/audit.mjs)

The stronger check follows the configuration transaction. The four external handles in its ABI matched the four inputs that the Fhish executor accepted from this mandate. At the final block its ceiling slot contained the resulting uint64 handle. The three membership mapping entries contained the resulting Boolean handles. Each allowed the mandate, denied the agent and had public decryption disabled. The other checked words included the executor pointer, supplier key hashes, used terms, requested quote and consumed flag. Solidity mappings expose only entries for known keys. This snapshot covers declared state and the keys evidenced in the interval. It cannot reconstruct overwritten values, arbitrary preimages or copies held by validators. [Solidity source](../src/HandoMandate.sol) · [Hosted extension](../src/JudgeDesk.sol) · [RPC results](proof/privacy-diana.json)

## What the buyer and model can read

The local Hando revision runs the bargaining code in a separate Node process. The parent passes the market, mode, optional supplier text and an audit flag over IPC. The child sends proposed transcript events back. The parent binds each event to its session and index and signs it. The worker receives a read grant for its two source files and package manifest. Haiku mode additionally grants access to the provider credential file. The owner policy, signing keys, journal, other environment variables and filesystem writes are outside those grants. [Launcher](../agent/isolated.mjs) · [Worker](../agent/buyer-worker.mjs) · [Signing host](../agent/negotiate.mjs)

On Node 26.5.0, a fresh process launched with each mode's actual permissions tried to read an existing owner-only file. Both reads returned `ERR_ACCESS_DENIED`. Both processes also lacked a write grant and subprocess permission. A normal model-free run through the same launcher produced 13 signed events and zero provider messages. This measures the local build and its trusted worker code. The first hosted rejection predates the process split. Later Hando runs use a newer release. A finite observation cannot prove that no future program, compromised host, supplied listing or operator can reveal a limit. [Permission check and results](proof/buyer-isolation.json) · [Reproduce](../scripts/privacy/process.mjs)

The two earlier stress sweeps covered 56 Haiku negotiations and 168 distinct provider response IDs. Their auditors searched the complete outbound request bodies and inbound response bodies in memory and recorded zero exact canary matches. The first sweep used an independently chosen canary. The second used the private limit of its test mandate. The historical harness ran the auditor and purchaser in one process. Those records establish what reached the model for the measured runs. The retained hosted transcript contains signed tool events and supplier replies. Raw historical provider payloads, provider retention, process memory, swap and backups were unavailable to this audit. [First sweep](proof/stress-results.json) · [Settlement sweep](proof/stress-settlement.json)

The audit also inspected all 13 retained stdout and stderr lines of the Hando API container from its creation at 09:53 UTC through 12:23 UTC on December 1. Zero lines contained a decimal token in the published ceiling range or either textual representation of the demo membership vector. The scanner ran on the VPS and returned only counts. Earlier containers and host-level logs fall outside that interval. [Timestamped log counts](proof/service-logs.json) · [Log scanner](../scripts/privacy/service-logs.py)

## Trust and inference

The owner who sets the policy knows it. The public roster identifies candidates. The application source and published scenarios reveal which demonstration suppliers qualify and which price range the demonstration targets. Observers can compare repeated decisions against the same policy. The buyer and supplier bots use separate signing keys controlled by the same hosted operator. Fhish evaluates ciphertexts off chain. A trusted dealer initialized the key set, and one VPS operator controls the two-of-three committee quorum. A successful signature or Merkle proof authenticates a statement or ciphertext commitment. Correct execution also depends on an available evaluator, watcher, committee and chain. [Fhish custody audit](https://github.com/nickthelegend/fhish-qorechain/blob/6f01d0d8912a9f88b0e856d0315786d536bd80a9/docs/PRIVACY.md) · [Hando protocol](HANDO-PAPER.md)

Run both checks from the repository root after linking dependencies. The chain reader uses public Diana RPC and native REST. The process test uses a disposable owner file.

```sh
node scripts/privacy/audit.mjs
node scripts/privacy/process.mjs
```

To reproduce the container measurement over an authenticated operator connection, run the scanner in the Hando service directory. It reads the running service's retained Docker logs.

```sh
ssh -i ~/.ssh/hackathon_vps root@201.18.198.162 'cd /opt/hk/blind-buyer && python3 -' < scripts/privacy/service-logs.py
```
