import type { Html } from "effect/ui/html"

const INLINE_START = "inline-start"
const ICON_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const
const SAVE_OUTLINE = "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"
const SAVE_LABEL = "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"
const SAVE_SLOT = "M7 3v4a1 1 0 0 0 1 1h7"

const icon = <Message>(h: Html.Tags<Message>) => h.svg.attrs(ICON_ATTRIBUTES)

export const saveIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(
      h.path.attr("d", SAVE_OUTLINE),
      h.path.attr("d", SAVE_LABEL),
      h.path.attr("d", SAVE_SLOT)
    )
