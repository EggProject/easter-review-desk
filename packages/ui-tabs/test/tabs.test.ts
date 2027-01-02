import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Tabs, TabsContent, TabsList, TabsRoot, TabsTrigger } from "../src/tabs.ts"

const Message = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
const Review = Html.component({
  name: "Review",
  props: Schema.Struct({ vertical: Schema.Boolean, blocked: Schema.Boolean }),
  model: Schema.String,
  message: Message,
}).make({
  init: () => "decision",
  update: { Changed: (_, { value }) => value },
  view: (h, active) => h.div(
    Tabs(h, {
      props: {
        value: active,
        activateOnFocus: true,
        tabs: [{ value: "decision", keepMounted: true }, { value: "notes", disabled: h.props.blocked }],
        orientation: h.props.vertical ? "vertical" : "horizontal",
      },
      onEmit: { Selected: ({ value }) => Message.Changed({ value }) },
      view: tabs => tabs.root(TabsRoot(h)).children(
        tabs.list(TabsList(h, h.props.vertical ? "line" : "default")).children(
          tabs.tab({ element: TabsTrigger(h), value: "decision" }).children("Decision"),
          tabs.tab({ element: TabsTrigger(h), value: "notes" }).children("Notes"),
        ),
        tabs.panel({ element: TabsContent(h), value: "decision" })?.children("Approve"),
        tabs.panel({ element: TabsContent(h), value: "notes" })?.children("Discuss"),
      ),
    }),
  ),
})

const decision = HtmlLocator.role("tab", { name: "Decision" })
const notes = HtmlLocator.role("tab", { name: "Notes" })

for (const vertical of [false, true]) {
  it.effect("selects a tab by keyboard with vertical " + String(vertical), () => Effect.gen(function*() {
    const play = yield* HtmlPlay.make(Review, { vertical, blocked: false })
    yield* play.expect(Locator.attr("data-slot", "tabs-list")).toHaveAttribute("data-variant", vertical ? "line" : "default")
    yield* play.expect(decision).toHaveAttribute("aria-selected", "true")
    yield* play.focus(decision)
    yield* play.press(vertical ? "ArrowDown" : "ArrowRight")
    yield* play.expect(notes).toBeFocused()
    yield* play.expect(notes).toHaveAttribute("aria-selected", "true")
    yield* play.expect(decision).toHaveAttribute("aria-selected", "false")
    yield* play.expect(HtmlLocator.role("tabpanel", { name: "Notes" })).toHaveText("Discuss")
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
}

it.effect("keeps the previous selection when keyboard navigation focuses a disabled tab", () => Effect.gen(function*() {
  const play = yield* HtmlPlay.make(Review, { vertical: false, blocked: true })
  yield* play.expect(notes).toHaveAttribute("aria-disabled", "true")
  yield* play.focus(decision)
  yield* play.press("ArrowRight")
  yield* play.expect(notes).toBeFocused()
  yield* play.expect(decision).toHaveAttribute("aria-selected", "true")
  yield* play.expect(HtmlLocator.role("tabpanel", { name: "Decision" })).toHaveText("Approve")
}).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
