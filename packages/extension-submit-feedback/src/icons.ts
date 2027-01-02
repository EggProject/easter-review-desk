import type { Html } from "effect/ui/html"

const SEND_OUTLINE = "M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z"
const SEND_FOLD = "M20.7 3.3 9.34 14.66"
const SETTINGS_OUTLINE = "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"
const SETTINGS_CENTER = { cx: "12", cy: "12", r: "3" } as const
const ICON_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const icon = <Message>(h: Html.Tags<Message>) => h.svg.attrs(ICON_ATTRIBUTES)

export const sendIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", "inline-start")
    .children(
      h.path.attr("d", SEND_OUTLINE),
      h.path.attr("d", SEND_FOLD)
    )

export const settingsIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", "inline-start")
    .children(
      h.path.attr("d", SETTINGS_OUTLINE),
      h.circle.attrs(SETTINGS_CENTER)
    )
