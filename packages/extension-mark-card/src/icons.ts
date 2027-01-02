import type { Html } from "effect/ui/html"

const ROUND_STROKE = "round" as const
const TRASH_ICON_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": ROUND_STROKE,
  "stroke-linejoin": ROUND_STROKE,
  "aria-hidden": "true"
} as const
const TRASH_PATH_LEFT = "M10 11v6" as const
const TRASH_PATH_RIGHT = "M14 11v6" as const
const TRASH_PATH_BODY = "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" as const
const TRASH_PATH_LID = "M3 6h18" as const
const TRASH_PATH_HANDLE = "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" as const

export const trashIcon = <Message>(h: Html.Tags<Message>) =>
  h.svg.attrs(TRASH_ICON_ATTRIBUTES).children(
    h.path.attr("d", TRASH_PATH_LEFT),
    h.path.attr("d", TRASH_PATH_RIGHT),
    h.path.attr("d", TRASH_PATH_BODY),
    h.path.attr("d", TRASH_PATH_LID),
    h.path.attr("d", TRASH_PATH_HANDLE)
  )
