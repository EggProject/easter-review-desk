import type { Html } from "effect/ui/html"

const ITEM_SLOT = "item" as const

function part<Message>(h: Html.Tags<Message>, slot: string) {
  return h.div.class("review-desk-" + slot).attr("data-slot", slot)
}

export const ItemGroup = <Message>(h: Html.Tags<Message>) => part(h, "item-group").attr("role", "list")

export function Item<Message>(h: Html.Tags<Message>, options: {
  readonly variant?: "default" | "outline" | "muted"
  readonly size?: "default" | "sm" | "xs"
} = {}) {
  const { variant = "default", size = "default" } = options
  return part(h, ITEM_SLOT).attrs({
    role: "listitem",
    "data-variant": variant,
    "data-size": size,
  })
}

export const ItemMedia = <Message>(h: Html.Tags<Message>, variant: "default" | "image" | "icon" = "default") =>
  part(h, "item-media").attr("data-variant", variant)

export const ItemContent = <Message>(h: Html.Tags<Message>) => part(h, "item-content")
export const ItemTitle = <Message>(h: Html.Tags<Message>) => part(h, "item-title")
export const ItemActions = <Message>(h: Html.Tags<Message>) => part(h, "item-actions")
export const ItemDescription = <Message>(h: Html.Tags<Message>) =>
  h.p.class("review-desk-item-description").attr("data-slot", "item-description")
