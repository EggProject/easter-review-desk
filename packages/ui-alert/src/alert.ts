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
