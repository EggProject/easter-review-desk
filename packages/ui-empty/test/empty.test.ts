import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../src/empty.ts"

const Inbox = Html.component({
  name: "EmptyInbox",
  props: Schema.Struct({ icon: Schema.Boolean }),
  model: Schema.Boolean,
  message: Schema.Literal("Refresh"),
}).make({
  init: () => false,
  update: () => true,
  view: (h, pending) => Empty(h).children(
    EmptyHeader(h).children(
      EmptyMedia(h, h.props.icon ? "icon" : undefined).children("0"),
      EmptyTitle(h).children("Inbox"),
      EmptyDescription(h).children(pending ? "Refreshing" : "No new items"),
    ),
    EmptyContent(h).children(h.button.on("click", "Refresh").children("Refresh")),
  ),
})

for (const icon of [false, true]) {
  const variant = icon ? "icon" : "default"
  it.effect("keeps the " + variant + " media and forwards user action to the inbox", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Inbox, { icon })
      scene
        .expect(Locator.attr("data-slot", "empty-icon")).toHaveAttributes({ "data-variant": variant })
        .expect(Locator.attr("data-slot", "empty-title")).toHaveText("Inbox")
        .expect(Locator.attr("data-slot", "empty-description")).toHaveText("No new items")
        .click(HtmlLocator.role("button", { name: "Refresh" }))
        .expect(Locator.attr("data-slot", "empty-description")).toHaveText("Refreshing")
    }))
}
