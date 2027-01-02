import { AlertDialog } from "@easter-review-desk/ui-alert-dialog/alert-dialog"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@easter-review-desk/ui-command/command"
import { ContextMenu } from "@easter-review-desk/ui-context-menu/context-menu"
import { HoverCard } from "@easter-review-desk/ui-hover-card/hover-card"
import { Popover } from "@easter-review-desk/ui-popover/popover"
import { Toast, Toaster } from "@easter-review-desk/ui-toast/toast"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { ExampleLabels } from "./control-labels.ts"

const Message = UiSchema.TaggedEnum({
  Palette: { open: Schema.Boolean },
  Command: { value: Schema.String },
  Confirm: { open: Schema.Boolean },
  Confirmed: {},
  Settled: { open: Schema.Boolean },
  Menu: { open: Schema.Boolean },
  Selected: { value: Schema.String },
  Preview: { open: Schema.Boolean },
  Details: { open: Schema.Boolean },
  Notice: { open: Schema.Boolean },
})

export const ComplexActions = Html.component({
  name: "ComplexActions",
  props: ExampleLabels,
  model: Schema.Struct({
    palette: Schema.Boolean, command: Schema.String, confirm: Schema.Boolean, confirmed: Schema.Boolean, closed: Schema.Boolean,
    menu: Schema.Boolean, selected: Schema.String, preview: Schema.Boolean, details: Schema.Boolean,
    notice: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({
    palette: false, command: "", confirm: false, confirmed: false, closed: false, menu: false, selected: "",
    preview: false, details: false, notice: false,
  }),
  update: {
    Palette: ($, { open }) => $.evolve({ palette: open }),
    Command: ($, { value }) => $.evolve({ palette: false, command: value }),
    Confirm: ($, { open }) => $.evolve({ confirm: open, closed: false }),
    Settled: ($, { open }) => $.evolve({ closed: !open }),
    Confirmed: $ => $.evolve({ confirm: false, confirmed: true, closed: false }),
    Menu: ($, { open }) => $.evolve({ menu: open }),
    Selected: ($, { value }) => $.evolve({ selected: value }),
    Preview: ($, { open }) => $.evolve({ preview: open }),
    Details: ($, { open }) => $.evolve({ details: open }),
    Notice: ($, { open }) => $.evolve({ notice: open }),
  },
  view: (h, model) => {
    const labels = h.props
    const navigation = [labels.inbox, labels.decisions].map(label => ({ value: label, label, group: "navigation" }))
    const items = [{ value: labels.change, label: labels.change }, { value: labels.accept, label: labels.accept, disabled: true }]
    return h.div.class("control-example-group").children(
      h.div.attr("data-example", "command").children(
        Button(h, { onPress: Message.Palette({ open: true }) }).children(labels.keys),
        CommandDialog(h, {
          props: { open: model.palette, title: labels.keys, description: labels.description },
          onEmit: { RequestedClose: () => Message.Palette({ open: false }), Settled: () => undefined },
          children: Command(h, {
            props: { items: navigation },
            onEmit: { QueryChanged: () => undefined, Picked: ({ value }) => Message.Command({ value }) },
            view: command => command.root(h.div).children(
              CommandInput(h, command, { placeholder: labels.keys }),
              CommandList(h, command, { label: labels.sidebar }).children(
                CommandEmpty(h, command).children(labels.empty),
                CommandGroup(h, command, { group: "navigation", heading: labels.sidebar }).children(
                  navigation.map(({ value, label }) => CommandItem(h, command, { value }).children(label)),
                ),
              ),
            ),
          }),
        }),
        h.output.children(model.command),
      ),
      h.div.attr("data-example", "alert-dialog").children(
        Button(h, { onPress: Message.Confirm({ open: true }) }).children(labels.accept),
        AlertDialog(h, {
          props: {
            open: model.confirm, title: labels.title, description: labels.description,
            cancel: labels.close, confirm: labels.accept,
          },
          onEmit: {
            Cancelled: () => Message.Confirm({ open: false }), Confirmed: () => Message.Confirmed(),
            Settled: ({ open }) => Message.Settled({ open }),
          },
        }),
        h.output.children(model.confirmed && model.closed ? labels.accepted : ""),
      ),
      h.div.attr("data-example", "context-menu").children(
        ContextMenu(h, {
          props: { open: model.menu, items },
          onEmit: {
            RequestedOpen: () => Message.Menu({ open: true }),
            RequestedClose: () => Message.Menu({ open: false }),
            Picked: ({ value }) => Message.Selected({ value }),
            Highlighted: () => undefined,
            Settled: () => undefined,
          },
          view: menu => h.div.children(
            menu.trigger(h.div).children(labels.more),
            menu.portal(h.div).children(menu.content(h.div).children(
              items.map(({ value, label }) => menu.item({ element: h.div, value }).children(label)),
            )),
          ),
        }),
        h.output.children(model.selected),
      ),
      h.div.attr("data-example", "hover-card").children(HoverCard(h, {
        props: { open: model.preview },
        onEmit: {
          RequestedOpen: () => Message.Preview({ open: true }),
          RequestedClose: () => Message.Preview({ open: false }),
          Settled: () => undefined,
        },
        view: card => h.div.children(
          card.trigger({ element: h.a.attr("id", "user-preview") }).children(labels.user),
          card.portal(h.div)?.children(card.positioner(h.div).children(card.popup(h.div).children(labels.initials))),
        ),
      })),
      h.div.attr("data-example", "popover").children(Popover(h, {
        props: { open: model.details },
        onEmit: {
          RequestedOpen: () => Message.Details({ open: true }),
          RequestedClose: () => Message.Details({ open: false }),
          Settled: () => undefined,
        },
        view: details => h.div.children(
          details.trigger({ element: h.button.attr("id", "open-comment") }).children(labels.comment),
          details.portal(h.div)?.children(
            details.positioner(h.div).children(details.popup(h.div).children(labels.description)),
          ),
        ),
      })),
      h.div.attr("data-example", "toast").children(
        Button(h, { onPress: Message.Notice({ open: true }) }).children(labels.saved),
        Toaster(h, {
          props: { label: labels.saved, notificationsKeyCode: "F6" },
          onDismiss: Message.Notice({ open: false }),
          children: [model.notice ? Toast(h, {
            props: { type: "success", typeLabel: labels.accepted, title: labels.saved, closeLabel: labels.close },
            onEmit: { Dismissed: () => Message.Notice({ open: false }), ActionPressed: () => undefined },
          }) : undefined],
        }),
      ),
    )
  },
})
