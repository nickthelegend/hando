// This process receives public purchasing options only. The signing host owns the session journal.
import { bargain } from "./bargain.mjs";

process.once("message", async ({ market, noLLM, note, audit }) => {
  try {
    const selected = await bargain(
      {
        market,
        noLLM,
        note,
        observe: audit
          ? (...observation) => process.send({ observation })
          : undefined,
      },
      (...event) => process.send({ event }),
    );
    process.send({ selected });
  } catch (error) {
    const message =
      /^(Anthropic Messages API returned HTTP \d+|Setup required · ANTHROPIC_API_KEY missing from anthropic.env)$/
          .test(error.message)
        ? error.message
        : "Buyer could not finish the negotiation.";
    process.send({ error: message });
  } finally {
    process.disconnect();
  }
});
