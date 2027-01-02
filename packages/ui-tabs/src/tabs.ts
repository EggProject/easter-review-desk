import type { Html } from "effect/ui/html"

// The kit owns selection, tab order, keyboard navigation and panel lifetime.
export { Tabs, TabsEvents, TabsProps } from "effect/ui/kit"

export const TabsRoot = <Message>(h: Html.Tags<Message>) =>
  h.div.class("review-desk-tabs").attr("data-slot", "tabs")

export const TabsList = <Message>(h: Html.Tags<Message>, variant: "default" | "line" = "default") =>
  h.div.attr("data-slot", "tabs-list").attr("data-variant", variant)

export const TabsTrigger = <Message>(h: Html.Tags<Message>) =>
  h.button.attr("data-slot", "tabs-trigger")

export const TabsContent = <Message>(h: Html.Tags<Message>) =>
  h.div.attr("data-slot", "tabs-content")
