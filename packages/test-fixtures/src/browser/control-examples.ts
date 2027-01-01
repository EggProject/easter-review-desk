import { Schema } from "effect"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { ControlFeedback } from "./control-feedback.ts"
import { ControlFields } from "./control-fields.ts"
import { ControlOverlays } from "./control-overlays.ts"
import { ExampleProps } from "./control-samples.ts"

export type ExampleImages = typeof ExampleProps.Type.images

export const ControlExamples = Html.component({
  name: "ControlExamples",
  props: ExampleProps,
  model: Schema.Struct({}),
  message: Schema.Never,
  children: $ => ({
    feedback: Component.child(ControlFeedback, { props: $.props }),
    fields: Component.child(ControlFields, { props: $.props.labels }),
    overlays: Component.child(ControlOverlays, { props: $.props }),
  }),
}).make({
  init: () => ({}),
  update: $ => $.model,
  view: h => h.main.class("control-examples").children(
    h.children.feedback(), h.children.fields(), h.children.overlays(),
  ),
})
