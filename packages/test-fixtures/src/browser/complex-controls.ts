import { Schema } from "effect"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { ComplexActions } from "./complex-actions.ts"
import { ComplexChoices } from "./complex-choices.ts"
import { ComplexLayout } from "./complex-layout.ts"
import { ComplexMedia, MediaLabels } from "./complex-media.ts"
import { ExampleLabels } from "./control-labels.ts"

export const ComplexControls = Html.component({
  name: "ComplexControls",
  props: Schema.Struct({ labels: ExampleLabels, media: MediaLabels }),
  model: Schema.Null,
  message: Schema.Never,
  children: $ => ({
    choices: Component.child(ComplexChoices, { props: $.props.labels }),
    layout: Component.child(ComplexLayout, { props: $.props.labels }),
    actions: Component.child(ComplexActions, { props: $.props.labels }),
    media: Component.child(ComplexMedia, { props: $.props.media }),
  }),
}).make({
  init: () => null,
  update: $ => $.model,
  view: h => h.main.class("control-examples").children(
    h.children.choices(), h.children.layout(), h.children.actions(), h.children.media(),
  ),
})
