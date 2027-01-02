import { Button } from "@easter-review-desk/ui-button/button"
import { ButtonGroup } from "@easter-review-desk/ui-button-group/button-group"
import { Field, FieldLabel } from "@easter-review-desk/ui-field/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@easter-review-desk/ui-input-group/input-group"
import { RadioGroup } from "@easter-review-desk/ui-radio-group/radio-group"
import { Select } from "@easter-review-desk/ui-select/select"
import { Slider } from "@easter-review-desk/ui-slider/slider"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"
import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { ExampleLabels } from "./control-labels.ts"

const Email = Html.ref("ContactEmail", "input")
const Message = UiSchema.TaggedEnum({
  Focus: {},
  Toggle: { value: Schema.Array(Schema.String) },
  Radio: { value: Schema.String },
  Move: { value: Schema.Number },
  Open: { open: Schema.Boolean },
  Select: { value: Schema.String },
  Email: { value: Schema.String },
  Decide: { value: Schema.String },
})

export const ComplexChoices = Html.component({
  name: "ComplexChoices",
  props: ExampleLabels,
  model: Schema.Struct({
    email: Schema.String, decision: Schema.String, filter: Schema.Array(Schema.String),
    radio: Schema.String, position: Schema.Number, open: Schema.Boolean, choice: Schema.String,
  }),
  message: Message,
}).make({
  init: () => ({ email: "", decision: "", filter: ["all"], radio: "inbox", position: 40, open: false, choice: "inbox" }),
  update: {
    Toggle: ($, { value }) => $.evolve({ filter: value }),
    Radio: ($, { value }) => $.evolve({ radio: value }),
    Move: ($, { value }) => $.evolve({ position: value }),
    Open: ($, { open }) => $.evolve({ open }),
    Select: ($, { value }) => $.evolve({ choice: value }),
    Focus: $ => $.run(HtmlCommand.focus(Email, () => Component.noop)),
    Email: ($, { value }) => $.evolve({ email: value }),
    Decide: ($, { value }) => $.evolve({ decision: value }),
  },
  view: (h, model) => {
    const labels = h.props
    const items = [{ value: "inbox", label: labels.inbox }, { value: "decisions", label: labels.decisions }]
    const filters = [{ value: "all", label: labels.all }, { value: "active", label: labels.active }]
    const action = (value: string) => Button(h, { variant: "outline", onPress: Message.Decide({ value }) }).children(value)
    return h.div.class("control-example-group").children(
      h.div.attr("data-example", "field").children(Field(h).children(
        FieldLabel(h, { htmlFor: "contact" }).children(labels.email),
        h.div.attr("data-example", "input-group").children(
          InputGroup(h).children(
            InputGroupInput(h, {
              props: { value: model.email },
              onUpdate: ({ value }) => Message.Email({ value }),
            }).ref(Email).attr("id", "contact").attr("type", "email"),
            InputGroupAddon(h).on("click", Message.Focus()).children(labels.user),
          ),
        ),
      )),
      h.div.attr("data-example", "button-group").children(
        ButtonGroup(h).children(action(labels.change), action(labels.accept)),
        h.output.children(model.decision),
      ),
      h.div.attr("data-example", "toggle-group").children(ToggleGroup(h, {
        props: { value: model.filter, items: filters },
        onEmit: { Toggled: ({ value }) => Message.Toggle({ value }) },
        view: group => group.root(h.div.attr("aria-label", labels.current)).children(
          filters.map(({ label, value }) => group.item({ element: h.button.attr("aria-label", label), value }).children(label)),
        ),
      })),
      h.div.attr("data-example", "radio-group").children(RadioGroup(h, {
        props: { value: model.radio, items },
        onEmit: { Picked: ({ value }) => Message.Radio({ value }) },
        view: group => group.root(h.div.attr("aria-label", labels.sidebar)).children(
          items.map(({ label, value }) => group.radio({ element: h.button.attr("aria-label", label), value }).children(
            group.indicator({ element: h.span.attr("aria-hidden", "true"), value }),
          )),
        ),
      })),
      h.div.attr("data-example", "slider").children(Slider(h, {
        props: { value: [model.position], min: 0, max: 100 },
        ariaLabel: labels.current,
        onEmit: {
          Moved: ({ value }) => typeof value === "number" || value[0] === undefined ? undefined : Message.Move({ value: value[0] }),
          Committed: () => undefined,
        },
      })),
      h.div.attr("data-example", "select").children(Select(h, {
        props: { items, open: model.open, value: model.choice },
        onEmit: {
          RequestedOpen: () => Message.Open({ open: true }),
          RequestedClose: () => Message.Open({ open: false }),
          Picked: ({ value }) => typeof value === "string" ? Message.Select({ value }) : undefined,
          Settled: () => undefined,
        },
        view: select => h.div.children(
          select.trigger({ element: h.button.attr("aria-label", labels.sidebar) }).children(select.value(h.span)),
          select.portal(h.div).children(select.content(h.div).children(
            select.scrollUpButton({ element: h.div }),
            select.list(h.div).children(select.group({ element: h.div, group: "navigation" }).children(
              items.map(({ value, label }) => select.item({ element: h.div, value }).children(
                select.itemText(h.div).children(label), select.itemIndicator({ element: h.span, value }),
              )),
            )),
            select.scrollDownButton({ element: h.div }),
          )),
        ),
      })),
    )
  },
})
