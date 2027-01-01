import type { Html } from "effect/ui/html"

export function Spinner<Message>(h: Html.Tags<Message>, label: string) {
  return h.svg.class("review-desk-spinner").attr("data-slot", "spinner")
    .attr("role", "status").attr("aria-label", label)
    .attr("viewBox", "0 0 24 24").attr("fill", "none")
    .attr("stroke", "currentColor").attr("stroke-width", String(2))
    .children(h.path.attr("d", "M21 12a9 9 0 1 1-6.219-8.56"))
}
