import type { Html } from "effect/ui/html"

function part<Message>(h: Html.Tags<Message>, slot: string) {
  return h.div.class("review-desk-" + slot).attr("data-slot", slot)
}

export function Alert<Message>(
  h: Html.Tags<Message>,
  variant: "default" | "warning" | "danger" | "destructive" = "default",
) {
  return part(h, "alert").attr("role", "alert").attr("data-variant", variant)
}

export const AlertTitle = <Message>(h: Html.Tags<Message>) => part(h, "alert-title")
export const AlertDescription = <Message>(h: Html.Tags<Message>) => part(h, "alert-description")
export const AlertAction = <Message>(h: Html.Tags<Message>) => part(h, "alert-action")

const STATUS_ICON = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const
const CIRCLE = { cx: "12", cy: "12", r: "10" } as const
const CHECK = "m16 9-5.5 5.5L8 12"
const STEM = { x1: "12", x2: "12", y1: "8", y2: "12" } as const
const DOT = { x1: "12", x2: "12.01", y1: "16", y2: "16" } as const

export function AlertStatusIcon<Message>(
  h: Html.Tags<Message>,
  status: "success" | "error"
) {
  return h.svg.attrs(STATUS_ICON).children(
    h.circle.attrs(CIRCLE),
    status === "success"
      ? h.path.attr("d", CHECK)
      : [h.line.attrs(STEM), h.line.attrs(DOT)]
  )
}
