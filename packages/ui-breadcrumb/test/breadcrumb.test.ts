import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import {
  Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "../src/breadcrumb.ts"

const Trail = Html.component({
  name: "Trail",
  props: Schema.Struct({ title: Schema.String, more: Schema.String }),
  model: Schema.Boolean,
  message: Schema.Literal("Follow"),
}).make({
  init: () => false,
  update: () => true,
  view: (h, followed) => Breadcrumb(h, h.props.title).children(
    BreadcrumbList(h).children(
      BreadcrumbItem(h).children(BreadcrumbLink(h, "#inbox").on("click", "Follow").children("Inbox")),
      BreadcrumbSeparator(h),
      BreadcrumbItem(h).children(BreadcrumbEllipsis(h, h.props.more)),
      BreadcrumbSeparator(h, "/"),
      BreadcrumbItem(h).children(BreadcrumbPage(h).children(followed ? "Inbox" : "Decisions")),
    ),
  ),
})

it.effect("names the trail, follows the link and identifies the current page", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Trail, { title: "Location", more: "More" })
    const home = HtmlLocator.role("link", { name: "Inbox" })
    const current = Locator.attr("aria-current", "page")
    scene.expect(HtmlLocator.role("navigation", { name: "Location" })).toExist()
      .expect(home).toHaveAttribute("href", "#inbox")
      .expect(current).toHaveAttribute("aria-disabled", "true")
      .expect(current).toHaveText("Decisions")
      .click(home).expect(current).toHaveText("Inbox")
  }))

it.effect("renders the translated ellipsis and hides both separators from the trail", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Trail, { title: "Útvonal", more: "Továbbiak" })
    const dots = Locator.attr("data-slot", "breadcrumb-ellipsis")
    scene.expect(dots).toHaveAttribute("aria-hidden", "true").expect(dots).toHaveText("Továbbiak")
      .expect(Locator.attr("data-slot", "breadcrumb-separator")).toHaveCount(2)
      .expect(Locator.attr("d", "m9 18 6-6-6-6")).toHaveCount(1)
      .expect(Locator.text("/")).toExist()
  }))
