import type { Html } from "effect/ui/html"

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline" | "ghost" | "link"

export function Badge<Message>(h: Html.Tags<Message>, variant: BadgeVariant = "default", href?: string) {
  const element = href === undefined ? h.span : h.a.attr("href", href)
  return element.attr("data-slot", "badge").attr("data-variant", variant).class("review-desk-badge")
}
