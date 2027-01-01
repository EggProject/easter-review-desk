import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@easter-review-desk/ui-card/card"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

export function ErrorState<Message, Requirements = never>(
  h: Html.Tags<Message>,
  options: {
    readonly title: string
    readonly description: string
    readonly action?: View.Input<Message, Requirements>
  },
) {
  return h.div.class("review-desk-error-state").children(
    Card(h).class("review-desk-error-card").children(
      CardHeader(h).class("review-desk-error-header").children(
        CardTitle(h).attr("role", "alert").children(options.title),
        CardDescription(h).children(options.description),
      ),
      options.action && CardContent(h).children(options.action),
    ),
  )
}
