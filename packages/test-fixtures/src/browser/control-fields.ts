import { Checkbox } from "@easter-review-desk/ui-checkbox/checkbox"
import { Collapsible } from "@easter-review-desk/ui-collapsible/collapsible"
import { Input } from "@easter-review-desk/ui-input/input"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { Label } from "@easter-review-desk/ui-label/label"
import { Progress } from "@easter-review-desk/ui-progress/progress"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import { Skeleton } from "@easter-review-desk/ui-skeleton/skeleton"
import { Spinner } from "@easter-review-desk/ui-spinner/spinner"
import { Switch } from "@easter-review-desk/ui-switch/switch"
import { Textarea } from "@easter-review-desk/ui-textarea/textarea"
import { Toggle } from "@easter-review-desk/ui-toggle/toggle"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { ExampleLabels } from "./control-labels.ts"

const Message = UiSchema.TaggedEnum({
  Email: { value: Schema.String },
  Comment: { value: Schema.String },
  All: { checked: Schema.Boolean },
  Active: { checked: Schema.Boolean },
  Accept: { pressed: Schema.Boolean },
  More: { open: Schema.Boolean },
})

export const ControlFields = Html.component({
  name: "ControlFields",
  props: ExampleLabels,
  model: Schema.Struct({
    email: Schema.String, comment: Schema.String, all: Schema.Boolean,
    active: Schema.Boolean, accept: Schema.Boolean, more: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({ email: "", comment: "", all: false, active: false, accept: false, more: false }),
  update: {
    Email: ($, { value }) => $.evolve({ email: value }),
    Comment: ($, { value }) => $.evolve({ comment: value }),
    All: ($, { checked }) => $.evolve({ all: checked }),
    Active: ($, { checked }) => $.evolve({ active: checked }),
    Accept: ($, { pressed }) => $.evolve({ accept: pressed }),
    More: ($, { open }) => $.evolve({ more: open }),
  },
  view: (h, model) => {
    const labels = h.props
    return h.div.class("control-example-group").children(
      h.div.attr("data-example", "input").children(
        Label(h, { htmlFor: "example-email" }).children(labels.email),
        Input(h, {
          props: { value: model.email },
          onUpdate: ({ value }) => Message.Email({ value }),
        }).attr("type", "email").attr("id", "example-email"),
      ),
      h.div.attr("data-example", "textarea").children(
        Label(h, { htmlFor: "example-comment" }).children(labels.comment),
        Textarea(h, {
          props: { value: model.comment },
          onUpdate: ({ value }) => Message.Comment({ value }),
        }).attr("id", "example-comment"),
      ),
      h.div.attr("data-example", "choices").class("control-example-line").children(
        Checkbox(h, {
          props: { checked: model.all },
          onEmit: { Toggled: ({ checked }) => Message.All({ checked }) },
          view: checkbox => checkbox.root(h.button.attr("aria-label", labels.all))
            .children(checkbox.indicator(h.span)),
        }),
        Switch(h, {
          props: { checked: model.active },
          onToggle: ({ checked }) => Message.Active({ checked }),
          element: h.button.attr("aria-label", labels.active),
        }),
        Toggle(h, {
          props: { pressed: model.accept },
          onToggle: ({ pressed }) => Message.Accept({ pressed }),
        }).children(labels.accept),
        Kbd(h).children(labels.enter),
      ),
      h.div.attr("data-example", "collapsible").children(
        Collapsible(h, {
          props: { open: model.more },
          onEmit: {
            Toggled: ({ open }) => Message.More({ open }),
            Settled: () => undefined,
          },
          view: collapsible => collapsible.root(h.div).children(
            collapsible.trigger(h.button).children(labels.more),
            collapsible.panel(h.div)?.children(labels.keys),
          ),
        }),
      ),
      h.div.attr("data-example", "progress").children(
        Progress(h, { props: { value: 50 }, label: labels.loading }),
      ),
      h.div.attr("data-example", "skeleton").children(Skeleton(h).class("control-example-skeleton")),
      h.div.attr("data-example", "spinner").children(Spinner(h, labels.loading)),
      h.div.attr("data-example", "scroll-area").children(
        ScrollArea(h, {
          class: "control-example-scroll",
          children: [labels.inbox, labels.all, labels.decisions, labels.keys, labels.sidebar].map(text => h.p(text)),
        }),
      ),
    )
  },
})
