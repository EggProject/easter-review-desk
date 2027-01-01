import type { Html } from "effect/ui/html"

function part<Message>(h: Html.Tags<Message>, slot: string) {
  return h.div.class("review-desk-" + slot).attr("data-slot", slot)
}

export const Empty = <Message>(h: Html.Tags<Message>) => part(h, "empty")
export const EmptyHeader = <Message>(h: Html.Tags<Message>) => part(h, "empty-header")
export const EmptyTitle = <Message>(h: Html.Tags<Message>) => part(h, "empty-title")
export const EmptyDescription = <Message>(h: Html.Tags<Message>) => part(h, "empty-description")
export const EmptyContent = <Message>(h: Html.Tags<Message>) => part(h, "empty-content")

export function EmptyMedia<Message>(h: Html.Tags<Message>, variant: "default" | "icon" = "default") {
  return part(h, "empty-icon").attr("data-variant", variant)
}
