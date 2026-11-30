# AI usage

Claude Haiku 4.5 is the live purchasing agent. A Messages API tool loop lets it ask each of two seller bots for an opening quote, ask for a discount and order the cheapest final quote. In the recorded run Folio Mill moved from 32 units to 29 and Ochre Press from 49 to 47. Ochre requested the owner’s maximum. Haiku continued through the tool interface and selected Folio. Each dispatched call, tool-use ID and signed seller reply appears in the [recording](docs/runs/a3b3017c-b0e5-4220-917d-289a099cc922.json).

The two sellers run local pricing logic. Their messages are untrusted input. The model receives public offers. Its tool schema carries one enumerated seller name, and the host enforces the order of operations and validates arguments before dispatch. The owner’s policy never appears in model context. The contract separately verifies who authorized the exact order and enforces the encrypted constraints even if the model selects an unfavorable offer.

Codex implemented the contract, agent, test harness, interface, documentation and verification scripts. Fhish provides the underlying cryptography, contracts, SDK, relayer, devchain and test FFI. Real execution evidence and deployment blockers are listed in [TESTING.md](TESTING.md).
