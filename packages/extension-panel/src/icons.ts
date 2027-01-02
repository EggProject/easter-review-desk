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
const CHECK_PATH = "M20 6 9 17l-5-5"
const DRAW_PATHS = [
  "M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z",
  "M5 3a2 2 0 0 0-2 2",
  "M19 3a2 2 0 0 1 2 2",
  "M5 21a2 2 0 0 1-2-2",
  "M9 3h1",
  "M9 21h2",
  "M14 3h1",
  "M3 9v1",
  "M21 9v2",
  "M3 14v1"
] as const
const RELOAD_PATHS = [
  "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8",
  "M21 3v5h-5"
] as const

const icon = <Message>(h: Html.Tags<Message>) => h.svg.attrs(ICON_ATTRIBUTES)

export const checkIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(h.path.attr("d", CHECK_PATH))

export const drawIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(DRAW_PATHS.map((path) => h.path.attr("d", path)))

export const reloadIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(RELOAD_PATHS.map((path) => h.path.attr("d", path)))
