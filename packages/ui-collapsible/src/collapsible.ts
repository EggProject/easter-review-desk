import { Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  Collapsible as KitCollapsible,
  CollapsibleEvents,
  CollapsibleProps
} from "effect/ui/kit"

export { CollapsibleEvents, CollapsibleProps }

export const Collapsible = Html.component({
  name: "Collapsible",
  props: CollapsibleProps,
  model: Schema.Struct({}),
  message: CollapsibleEvents,
  events: CollapsibleEvents
}).make({
  init: () => ({}),
  update: ($, event) => $.emit(event),
  parts: (p) =>
    p.child(KitCollapsible, {
      props: p.props,
      onEmit: {
        Toggled: (event) => event,
        Settled: (event) => event
      },
      parts: (collapsible) => ({
        ...collapsible,
        root: p.part(collapsible.root, (b) =>
          b
            .attrs({
              class: [b.elementAttrs.class, "review-desk-collapsible"].filter(Boolean).join(" "),
              "data-slot": "collapsible"
            })
        ),
        trigger: p.part(collapsible.trigger, (b) =>
          b
            .class("review-desk-collapsible-trigger")
            .attrs({ "data-slot": "collapsible-trigger" })
        ),
        panel: p.part(collapsible.panel, (b) =>
          b
            .attrs({
              class: [b.elementAttrs.class, "review-desk-collapsible-content"].filter(Boolean).join(" "),
              "data-slot": "collapsible-content"
            })
        )
      })
    })
})

export const CollapsibleTrigger = <Msg>(h: Html.H<Msg>) =>
  h.button
    .class("review-desk-collapsible-trigger")
    .attrs({ "data-slot": "collapsible-trigger" })

export const CollapsibleContent = <Msg>(h: Html.H<Msg>) =>
  h.div
    .class("review-desk-collapsible-content")
    .attrs({ "data-slot": "collapsible-content" })
