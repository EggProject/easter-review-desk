import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "../src/item.ts"

const Inbox = Html.component({
  name: "Inbox",
  props: Schema.Struct({ compact: Schema.Boolean }),
  model: Schema.Boolean,
  message: Schema.Literal("Open"),
}).make({
  init: () => false,
  update: () => true,
  view: (h, active) => ItemGroup(h).children(
    Item(h, { size: h.props.compact ? "sm" : "default", variant: active ? "muted" : "outline" }).children(
      ItemMedia(h, "icon").children("A"),
      ItemContent(h).children(ItemTitle(h).children("Review"), ItemDescription(h).children("A menu")),
      ItemActions(h).children(h.button.on("click", "Open").children("Open")),
    ),
  ),
})

for (const compact of [false, true]) {
  it.effect("keeps the item and its action together with compact " + String(compact), () => Effect.gen(function*() {
    const scene = yield* HtmlScene.make(Inbox, { compact })
    const row = Locator.attr("data-slot", "item")
    scene.expect(Locator.attr("role", "list")).toHaveCount(1)
      .expect(row).toHaveAttributes({ role: "listitem", "data-variant": "outline", "data-size": compact ? "sm" : "default" })
      .expect(Locator.attr("data-slot", "item-title")).toHaveText("Review")
      .expect(Locator.attr("data-slot", "item-description")).toHaveText("A menu")
      .expect(Locator.attr("data-slot", "item-media")).toHaveText("A")
      .click(HtmlLocator.role("button", { name: "Open" }))
      .expect(row).toHaveAttribute("data-variant", "muted")
  }))
}
