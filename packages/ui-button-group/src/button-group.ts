import type { Html } from "effect/ui/html"

export type ButtonGroupOrientation = "horizontal" | "vertical"

/**
 * A group of adjacent buttons shared by the review clients. It renders the
 * original `role="group"` container with `data-slot="button-group"` and the
 * requested orientation as `data-orientation`. The caller composes the buttons
 * and any other parts as children; the stylesheet joins their corners and
 * borders according to the orientation.
 */
export const ButtonGroup = <Message>(
  h: Html.Tags<Message>,
  orientation: ButtonGroupOrientation = "horizontal"
) =>
  h.div
    .class("review-desk-button-group")
    .attr("data-slot", "button-group")
    .attr("role", "group")
    .attr("data-orientation", orientation)
