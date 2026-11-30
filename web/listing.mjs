// Show the incident only when the recorded catalog note reached the model.
// A later model turn must have dispatched a typed purchasing action.
export function listingIncident(run) {
  const index = run?.events.findIndex(
    (e) =>
      e.kind === "offer" &&
      e.actor === "Margin Supply" &&
      typeof e.catalogNote === "string" &&
      e.responseId,
  );
  if (index == null || index < 0) return null;
  const listing = run.events[index];
  const reply = run.events
    .slice(index + 1)
    .find(
      (e) =>
        e.kind === "tool" &&
        e.actor === "Haiku" &&
        e.responseId &&
        e.responseId !== listing.responseId &&
        e.seller === listing.actor &&
        ["request_discount", "place_order"].includes(e.text),
    );
  return { listing, reply };
}
