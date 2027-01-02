import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import {
  FocusGroupInput,
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from "../src/input-group.ts"

const SearchMessage = UiSchema.TaggedEnum({
  ChangedQuery: { value: Schema.String }
})

const SearchField = Html.component({
  name: "SearchField",
  props: Schema.Struct({ disabled: Schema.Boolean }),
  model: Schema.Struct({ query: Schema.String, updates: Schema.Number }),
  message: SearchMessage
}).make({
  init: () => ({ query: "open", updates: 0 }),
  update: {
    ChangedQuery: ($, { value }) =>
      $.evolve({ query: value, updates: $.model.updates + 1 })
  },
  view: (h, model) =>
    h.div(
      h.label.attr("for", "query").children("Search decisions"),
      InputGroup(h).attr("aria-label", "Search controls").children(
        InputGroupAddon(h).children("Find"),
        InputGroupInput(h, {
          props: { value: model.query, disabled: h.props.disabled },
          onUpdate: ({ value }) => SearchMessage.ChangedQuery({ value })
        })
          .attr("id", "query")
          .attr("type", "email")
          .attr("placeholder", "Search")
      ),
      h.p.attr("role", "status").children(
        `${String(model.updates)}:${model.query}`
      )
    )
})

const AlignedGroups = Html.component({
  name: "AlignedGroups",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    InputGroup(h).class("caller-group").children(
      InputGroupAddon(h, "inline-start")
        .attr("data-caller", "first")
        .children("Start"),
      InputGroupAddon(h, "inline-end").children("End"),
      InputGroupAddon(h, "block-start").children("Top"),
      InputGroupAddon(h, "block-end").children("Bottom"),
      InputGroupInput(h, {
        element: h.input
          .class("caller-input")
          .attr("data-caller", "yes"),
        props: { value: "kept" }
      }).attr("aria-label", "Stacked input")
    )
})

describe("InputGroup", () => {
  it.effect("renders the group, addon and labelled input parts", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SearchField, { disabled: false })
      const group = Locator.attr("data-slot", "input-group")
      const addon = Locator.attr("data-slot", "input-group-addon")
      const input = HtmlLocator.role("textbox", { name: "Search decisions" })

      scene
        .expectMount(addon, FocusGroupInput({}))
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-input-group",
          "data-slot": "input-group",
          role: "group",
          "aria-label": "Search controls"
        })
        .expect(HtmlLocator.role("group", { name: "Search controls" }))
        .toExist()
        .expect(HtmlLocator.role("group"))
        .toHaveCount(2)
        .expect(addon)
        .toHaveAttributes({
          class: "review-desk-input-group-addon",
          "data-slot": "input-group-addon",
          role: "group",
          "data-align": "inline-start"
        })
        .expect(addon)
        .toHaveText("Find")
        .expect(input)
        .toHaveAccessibleName("Search decisions")
        .expect(input)
        .toHaveAttributes({
          class: "review-desk-input review-desk-input-group-input",
          "data-slot": "input-group-control",
          id: "query",
          type: "email",
          placeholder: "Search"
        })
        .expect(input)
        .toHaveValue("open")
    }))

  it.effect("sends input events to the parent and respects disabled", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SearchField, { disabled: false })
      const input = HtmlLocator.role("textbox", { name: "Search decisions" })
      const status = Locator.attr("role", "status")

      scene
        .expectMount(FocusGroupInput({}))
        .type(input, "closed")
        .expect(input)
        .toHaveValue("closed")
        .expect(status)
        .toHaveText("1:closed")
        .type(input, "done")
        .expect(input)
        .toHaveValue("done")
        .expect(status)
        .toHaveText("2:done")

      const disabled = yield* HtmlScene.make(SearchField, { disabled: true })
      disabled.expectMount(FocusGroupInput({}))
      disabled
        .expect(input)
        .toBeDisabled()
        .expect(input)
        .toHaveValue("open")
        .expect(status)
        .toHaveText("0:open")

      expect(() => disabled.type(input, "ignored")).toThrow()
      disabled
        .expect(input)
        .toHaveValue("open")
        .expect(status)
        .toHaveText("0:open")
        .props((props) => ({ ...props, disabled: false }))
        .type(input, "next")
        .expect(input)
        .toHaveValue("next")
        .expect(status)
        .toHaveText("1:next")
    }))

  it.effect("applies every alignment and layers on a caller's input", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(AlignedGroups, {})
      for (const alignment of ["inline-start", "inline-end", "block-start", "block-end"]) {
        scene.expectMount(Locator.attr("data-align", alignment), FocusGroupInput({}))
      }
      const group = Locator.attr("data-slot", "input-group")
      const addons = Locator.attr("data-slot", "input-group-addon")
      const input = HtmlLocator.role("textbox", { name: "Stacked input" })

      scene
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-input-group caller-group",
          "data-slot": "input-group"
        })
        .expect(addons)
        .toHaveCount(4)
        .expect(Locator.attr("data-align", "inline-start"))
        .toHaveAttributes({
          class: "review-desk-input-group-addon",
          "data-slot": "input-group-addon",
          role: "group",
          "data-align": "inline-start",
          "data-caller": "first"
        })
        .expect(Locator.attr("data-align", "inline-end"))
        .toHaveAttributes({
          class: "review-desk-input-group-addon",
          "data-slot": "input-group-addon",
          role: "group",
          "data-align": "inline-end"
        })
        .expect(Locator.attr("data-align", "block-start"))
        .toHaveAttributes({
          class: "review-desk-input-group-addon",
          "data-slot": "input-group-addon",
          role: "group",
          "data-align": "block-start"
        })
        .expect(Locator.attr("data-align", "block-end"))
        .toHaveAttributes({
          class: "review-desk-input-group-addon",
          "data-slot": "input-group-addon",
          role: "group",
          "data-align": "block-end"
        })
        .expect(input)
        .toHaveAttributes({
          class: "caller-input review-desk-input review-desk-input-group-input",
          "data-slot": "input-group-control",
          "data-caller": "yes"
        })
        .expect(input)
        .toHaveValue("kept")
        .expect(Locator.text("Find"))
        .toBeAbsent()
    }))
})
