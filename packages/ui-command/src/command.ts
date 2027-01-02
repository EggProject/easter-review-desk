import { Schema } from "effect"
import { UiSchema, View } from "effect/ui"
import type { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  Combobox,
  ComboboxFilterMode,
  ComboboxItem,
  Dialog,
  DialogDismissReason
} from "effect/ui/kit"
import type { ComboboxProps } from "effect/ui/kit"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from "@easter-review-desk/ui-input-group/input-group"

type DivElement<Msg, R = never> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>

/**
 * One selectable option of a `Command`: the value returned when it is
 * picked, the text matched while filtering, and the group key of the
 * `CommandGroup` that draws it.
 */
export const CommandProps = Schema.Struct({
  items: Schema.Array(ComboboxItem),
  filter: Schema.optional(ComboboxFilterMode),
  locale: Schema.optional(Schema.String)
})

export type CommandProps = typeof CommandProps.Type

/**
 * What a `Command` reports to its parent. `QueryChanged` follows the text
 * typed into the search field, and `Picked` carries the value of the chosen
 * option.
 */
export const CommandEvents = UiSchema.TaggedEnum({
  QueryChanged: { query: Schema.String },
  Picked: { value: Schema.String }
})

export type CommandEvents = typeof CommandEvents.Type

const CommandMessage = UiSchema.TaggedEnum({
  RequestedInputValue: { inputValue: Schema.String },
  PickedValue: { value: Schema.String }
})

const CommandModel = Schema.Struct({
  query: Schema.String
})

const searchIcon = <Message>(h: Html.Tags<Message>) =>
  h.svg
    .class("review-desk-command-input-icon")
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true"
    })
    .children(
      h.circle.attrs({ cx: String(11), cy: String(11), r: String(8) }),
      h.path.attr("d", "m21 21-4.3-4.3")
    )

/**
 * A command palette list. It owns the search text and the inline combobox
 * that filters the grouped options, highlights the first match and picks the
 * highlighted option with Enter or a click. The caller supplies every label
 * and draws the parts in a `view` closure; the parent follows the query and
 * the picked value through `CommandEvents`.
 */
export const Command = Html.component({
  name: "Command",
  props: CommandProps,
  model: CommandModel,
  message: CommandMessage,
  events: CommandEvents
}).make({
  init: () => ({ query: "" }),
  update: {
    RequestedInputValue: ($, { inputValue }) =>
      inputValue === $.model.query
        ? $.model
        : $.evolve({ query: inputValue }).emit(
          CommandEvents.QueryChanged({ query: inputValue })
        ),
    PickedValue: ($, { value }) => $.emit(CommandEvents.Picked({ value }))
  },
  parts: (p, model) =>
    p.child(Combobox, {
      props: {
        open: false,
        inline: true,
        autoHighlight: true,
        openOnInputClick: false,
        inputValue: model.query,
        items: p.props.items,
        filter: p.props.filter ?? "contains",
        ...(p.props.locale === undefined ? {} : { locale: p.props.locale })
      } satisfies ComboboxProps,
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => undefined,
        Picked: ({ value }) =>
          typeof value === "string"
            ? CommandMessage.PickedValue({ value })
            : undefined,
        RequestedInputValue: ({ inputValue, reason }) =>
          reason === "input-change"
            ? CommandMessage.RequestedInputValue({ inputValue })
            : undefined,
        Highlighted: () => undefined,
        Settled: () => undefined
      },
      parts: (combobox) => {
        const shownItem = (value: string) =>
          combobox.items.some((item) => item.value === value)
        const shownGroup = (group: string) =>
          combobox.items.some((item) => item.group === group)

        const root = p.part("div", (b) =>
          b
            .class("review-desk-command")
            .attr("data-slot", "command"))

        const input = p.part(combobox.input, (b) =>
          b
            .class("review-desk-command-input")
            .attr("data-slot", "command-input"))

        const list = p.part(combobox.list, (b) =>
          b
            .class("review-desk-command-list")
            .attr("data-slot", "command-list"))

        const empty = p.part(combobox.empty, (b) =>
          b
            .class("review-desk-command-empty")
            .attr("data-slot", "command-empty"))

        const groupStyle = p.part("div", (b, hidden: boolean) =>
          b
            .class("review-desk-command-group")
            .attr("data-slot", "command-group")
            .attr("hidden", hidden ? "" : undefined))

        const groupLabelStyle = p.part("div", (b) =>
          b.class("review-desk-command-group-label"))

        const groupLabel = View.wrapPart(
          combobox.groupLabel,
          <Msg, R>(
            options: { readonly element: DivElement<Msg, R>; readonly group: string }
          ): DivElement<Msg, R> =>
            groupLabelStyle(combobox.groupLabel(options))
        )

        const group = View.wrapPart(
          combobox.group,
          <Msg, R>(
            options: { readonly element: DivElement<Msg, R>; readonly group: string }
          ): DivElement<Msg, R> =>
            groupStyle(
              combobox.group(options),
              !shownGroup(options.group)
            )
        )

        const itemStyle = p.part("div", (b, hidden: boolean) =>
          b
            .class("review-desk-command-item")
            .attr("data-slot", "command-item")
            .attr("hidden", hidden ? "" : undefined))

        const item = View.wrapPart(
          combobox.item,
          <Msg, R>(
            options: { readonly element: DivElement<Msg, R>; readonly value: string }
          ): DivElement<Msg, R> =>
            itemStyle(combobox.item(options), !shownItem(options.value))
        )

        return {
          query: model.query,
          root,
          input,
          list,
          empty,
          group,
          groupLabel,
          item
        }
      }
    })
})

export type CommandParts = Component.Headless.Parts<typeof Command>

export const CommandDialogProps = Schema.Struct({
  open: Schema.Boolean,
  title: Schema.String,
  description: Schema.String
})

export type CommandDialogProps = typeof CommandDialogProps.Type

export const CommandDialogEvents = UiSchema.TaggedEnum({
  RequestedClose: { reason: DialogDismissReason },
  Settled: { open: Schema.Boolean }
})

export type CommandDialogEvents = typeof CommandDialogEvents.Type

export interface CommandDialogHandlers<Msg> {
  readonly RequestedClose?:
    | ((event: { readonly reason: typeof DialogDismissReason.Type }) => Msg | undefined)
    | undefined
  readonly Settled?:
    | ((event: { readonly open: boolean }) => Msg | undefined)
    | undefined
}

/**
 * The dialog around a `Command`. It uses the headless `Dialog` of
 * `effect/ui/kit` for the top layer, dismissal, focus trap and focus return,
 * and draws the original visually hidden title and description. The caller
 * owns `open`, passes translated `title` and `description`, and decides
 * whether a close request closes the dialog.
 */
export const CommandDialog = <
  Msg,
  C extends View.Input<Msg, unknown>
>(
  h: Html.H<Msg>,
  options: {
    readonly props: CommandDialogProps
    readonly onEmit?: CommandDialogHandlers<Msg> | undefined
    readonly children: C
  }
) =>
  Dialog(h, {
    props: { open: options.props.open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: (event) =>
        options.onEmit?.RequestedClose?.({ reason: event.reason }),
      Settled: (event) => options.onEmit?.Settled?.({ open: event.open })
    },
    view: (dialog) =>
      h.div
        .class("review-desk-command-dialog")
        .attr("data-slot", "command-dialog")
        .children(
          dialog
            .portal(
              h.div
                .class("review-desk-command-dialog-portal")
                .attr("data-slot", "dialog-portal")
            )
            ?.children(
              dialog.backdrop(
                h.div
                  .class("review-desk-command-dialog-overlay")
                  .attr("data-slot", "dialog-overlay")
              ),
              dialog
                .viewport(
                  h.div
                    .class("review-desk-command-dialog-viewport")
                    .attr("data-slot", "command-dialog-viewport")
                )
                .children(
                  dialog
                    .popup(h.div)
                    .class("review-desk-command-dialog-content")
                    .attr("data-slot", "dialog-content")
                    .children(
                      h.div
                        .class("review-desk-command-dialog-header")
                        .attr("data-slot", "dialog-header")
                        .children(
                          dialog
                            .title(h.h2)
                            .class("review-desk-command-dialog-title")
                            .attr("data-slot", "dialog-title")
                            .children(options.props.title),
                          dialog
                            .description(h.p)
                            .class("review-desk-command-dialog-description")
                            .attr("data-slot", "dialog-description")
                            .children(options.props.description)
                        ),
                      options.children
                    )
                )
            )
        )
  })

/**
 * The search field of a `Command`, built on the shared `InputGroup`. It
 * wraps the inline combobox input, shows the search icon addon and takes
 * the already translated placeholder text.
 */
export const CommandInput = <Msg>(
  h: Html.H<Msg>,
  command: CommandParts,
  options: { readonly placeholder?: string | undefined } = {}
) =>
  h.div
    .class("review-desk-command-input-wrapper")
    .attr("data-slot", "command-input-wrapper")
    .children(
      InputGroup(h).class("review-desk-command-input-group").children(
        command.input(
          InputGroupInput(h, { props: { value: command.query } })
        ).attr("placeholder", options.placeholder),
        InputGroupAddon(h, "inline-start")
          .class("review-desk-command-input-addon")
          .children(searchIcon(h))
      )
    )

/**
 * The list of a `Command`. The caller names it with the translated `label`,
 * and supplies its options as children.
 */
export const CommandList = <Msg>(
  h: Html.H<Msg>,
  command: CommandParts,
  options: { readonly label: string }
) => command.list(h.div).attr("aria-label", options.label)

/**
 * The message of a `Command` while no option matches the query. The caller
 * adds the translated text as children.
 */
export const CommandEmpty = <Msg>(
  h: Html.H<Msg>,
  command: CommandParts
) => command.empty(h.div)

/**
 * A group of `Command` options. Every option of the group takes the same
 * `group` key in the `Command`'s `items`, and the caller adds the options as
 * children after the translated `heading`.
 */
export const CommandGroup = <Msg>(
  h: Html.H<Msg>,
  command: CommandParts,
  options: { readonly group: string; readonly heading: string }
) =>
  command.group({ element: h.div, group: options.group }).children(
    command
      .groupLabel({ element: h.div, group: options.group })
      .children(options.heading)
  )

/**
 * One option of a `Command`. Its visible text is the caller's children; the
 * matching `Command` item carries the same translated text as its label and
 * the value the `Picked` event reports.
 */
export const CommandItem = <Msg>(
  h: Html.H<Msg>,
  command: CommandParts,
  options: { readonly value: string }
) => command.item({ element: h.div, value: options.value })
