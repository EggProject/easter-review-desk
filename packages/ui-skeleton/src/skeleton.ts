import type { Html } from "effect/ui/html"

export const Skeleton = <Message>(h: Html.Tags<Message>) =>
  h.div.attr("data-slot", "skeleton").class("review-desk-skeleton")
