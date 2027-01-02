import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { ButtonGroup } from "../src/button-group.ts"

const GroupMessage = UiSchema.TaggedEnum({
  PressedChange: {},
  PressedAccept: {}
})

const OrientationProps = Schema.Struct({
  orientation: Schema.optional(
    Schema.Literals(["horizontal", "vertical"])
  )
})

const DecisionGroup = Html.component({
  name: "DecisionGroup",
  props: OrientationProps,
  model: Schema.Struct({ decided: Schema.String }),
  message: GroupMessage
}).make({
  init: () => ({ decided: "waiting" }),
  update: {
    PressedChange: ($) => $.evolve({ decided: "change" }),
    PressedAccept: ($) => $.evolve({ decided: "accept" })
  },
  view: (h, model) =>
    h.div(
      ButtonGroup(h, h.props.orientation)
        .class("decision-group")
        .attr("aria-label", "Decision actions")
        .children(
          h.button
            .class("review-desk-button")
            .attr("data-slot", "button")
            .attr("type", "button")
            .on("click", GroupMessage.PressedChange())
            .children("Request changes"),
          h.button
            .class("review-desk-button")
            .attr("data-slot", "button")
            .attr("type", "button")
            .on("click", GroupMessage.PressedAccept())
            .children("Accept")
        ),
      h.p.attr("role", "status").children(model.decided)
    )
})

const DefaultGroup = Html.component({
  name: "DefaultGroup",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    ButtonGroup(h).attr("aria-label", "Framing").children(
      h.button.attr("type", "button").children("Previous"),
      h.button.attr("type", "button").children("Next")
    )
})

describe("ButtonGroup", () => {
  it.effect("renders the horizontal default with group semantics", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DefaultGroup, {})
      const group = Locator.attr("data-slot", "button-group")

      scene
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-button-group",
          "data-slot": "button-group",
          role: "group",
          "data-orientation": "horizontal"
        })
        .expect(HtmlLocator.role("group", { name: "Framing" }))
        .toExist()
        .expect(HtmlLocator.role("button"))
        .toHaveCount(2)
    }))

  it.effect("keeps the caller's attributes and switches orientation", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DecisionGroup, {
        orientation: "vertical"
      })
      const group = Locator.attr("data-slot", "button-group")

      scene
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-button-group decision-group",
          "data-slot": "button-group",
          role: "group",
          "aria-label": "Decision actions",
          "data-orientation": "vertical"
        })
        .props((props) => ({ ...props, orientation: "horizontal" }))
        .expect(group)
        .toHaveAttribute("data-orientation", "horizontal")
    }))

  it.effect("sends each adjacent button's press to the parent", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DecisionGroup, {})
      const status = Locator.attr("role", "status")

      scene
        .expect(HtmlLocator.role("button", { name: "Request changes" }))
        .toHaveAccessibleName("Request changes")
        .click(HtmlLocator.role("button", { name: "Request changes" }))
        .expect(status)
        .toHaveText("change")
        .click(HtmlLocator.role("button", { name: "Accept" }))
        .expect(status)
        .toHaveText("accept")
    }))
})
