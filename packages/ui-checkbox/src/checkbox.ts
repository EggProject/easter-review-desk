import { Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  Checkbox as KitCheckbox,
  CheckboxEvents,
  CheckboxProps
} from "effect/ui/kit"

export { CheckboxEvents, CheckboxProps }

const checkIcon = () =>
  new Html.Element<never>("svg")
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "aria-hidden": "true"
    })
    .children(new Html.Element<never>("polyline").attr("points", "20 6 9 17 4 12"))

export const Checkbox = Html.component({
  name: "Checkbox",
  props: CheckboxProps,
  model: Schema.Struct({}),
  message: CheckboxEvents,
  events: CheckboxEvents
}).make({
  init: () => ({}),
  update: ($, event) => $.emit(event),
  parts: (p) =>
    p.child(KitCheckbox, {
      props: p.props,
      onEmit: {
        Toggled: (event) => event
      },
      parts: (checkbox) => ({
        ...checkbox,
        root: p.part(checkbox.root, (b) =>
          b.class("review-desk-checkbox").attr("data-slot", "checkbox")),
        indicator: p.part(checkbox.indicator, (b) =>
          b
            .class("review-desk-checkbox-indicator")
            .attr("data-slot", "checkbox-indicator")
            .children(checkIcon()))
      })
    })
})
