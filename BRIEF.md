# Blind Buyer: an agent that can't be talked into overpaying

**Pitch.** Every AI buying agent has a weak spot: it knows the most its owner will pay. So a seller, or a prompt hidden in a product listing, can talk that number out of it.

Blind Buyer never knows its limit. The owner seals the ceiling and the approved suppliers with Fhish. Sellers make offers, and QoreChain checks "offer ≤ the sealed max" on encrypted numbers. The agent negotiates freely, pays only when the chain says yes, and nobody can learn or probe the limit: not the seller, not an injected prompt, not the agent itself.

Category: **Post-Quantum AI Agents**, QoreChain "Build Before Q-Day". The deadline is Dec 2 2026 23:59 UTC.

**Track requirements**, each shown in a README table:
1. The agent's own **scoped EVM window**: transaction, value, duration and target limits.
2. **Smart-account spending rules**: here the rules themselves are encrypted.
3. **Authenticated messaging**: offers and agent messages are signed with ML-DSA-87 and verified with pqcVerify.

Add an AI_USAGE.md for Best AI-Native.
