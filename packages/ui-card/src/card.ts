import type { Html } from "effect/ui/html"

function part<Message>(h: Html.Tags<Message>, slot: string) {
  return h.div.class("review-desk-" + slot).attr("data-slot", slot)
}

export function Card<Message>(h: Html.Tags<Message>, size: "default" | "sm" = "default") {
  return part(h, "card").attr("data-size", size)
}

export const CardHeader = <Message>(h: Html.Tags<Message>) => part(h, "card-header")
export const CardTitle = <Message>(h: Html.Tags<Message>) => part(h, "card-title")
export const CardDescription = <Message>(h: Html.Tags<Message>) => part(h, "card-description")
export const CardAction = <Message>(h: Html.Tags<Message>) => part(h, "card-action")
export const CardContent = <Message>(h: Html.Tags<Message>) => part(h, "card-content")
export const CardFooter = <Message>(h: Html.Tags<Message>) => part(h, "card-footer")
