import { Schema } from "effect"
import { Command as EffectCommand, UiSchema, View } from "effect/ui"
import type { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import {
  Autocomplete,
  AutocompleteFilterMode,
  AutocompleteItem,
  Dialog,
  DialogDismissReason
} from "effect/ui/kit"
import type { AutocompleteProps } from "effect/ui/kit"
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
  items: Schema.Array(AutocompleteItem),
  filter: Schema.optional(AutocompleteFilterMode),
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
  ChangedActive: { value: Schema.NullOr(Schema.String) },
  PickedValue: { value: Schema.String },
  ClickedSearchIcon: {}
})

const CommandModel = Schema.Struct({
  query: Schema.String,
  active: Schema.NullOr(Schema.String)
})

const ROUND_STROKE = "round" as const

const COMMAND_SLOT = "command" as const
const CommandSearchInput = Html.ref("CommandSearchInput", "input")

const searchIcon = <Message>(h: Html.Tags<Message>) =>
  h.svg
    .class("review-desk-command-input-icon")
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linecap": ROUND_STROKE,
      "stroke-linejoin": ROUND_STROKE,
      "aria-hidden": "true"
    })
    .children(
      h.circle.attrs({ cx: String(11), cy: String(11), r: String(8) }),
      h.path.attr("d", "m21 21-4.3-4.3")
    )

/**
 * A command palette list. It owns the search text and the inline autocomplete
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
  init: () => ({ query: "", active: null }),
  update: {
    RequestedInputValue: ($, { inputValue }) =>
      inputValue === $.model.query
        ? $.model
        : $.evolve({ query: inputValue, active: null }).emit(
          CommandEvents.QueryChanged({ query: inputValue })
        ),
    ChangedActive: ($, { value }) => $.evolve({ active: value }),
    PickedValue: ($, { value }) => $.emit(CommandEvents.Picked({ value })),
    ClickedSearchIcon: ($) =>
      $.run(
        HtmlCommand.Focus.make({ ref: CommandSearchInput }).pipe(
          EffectCommand.asNoop
        )
      )
  },
  parts: (p, model) =>
    p.child(Autocomplete, {
      props: {
        open: false,
        inline: true,
        autoHighlight: "always",
        openOnInputClick: false,
        value: model.query,
        items: p.props.items,
        filter: p.props.filter ?? "contains",
        ...(p.props.locale === undefined ? {} : { locale: p.props.locale })
      } satisfies AutocompleteProps,
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => undefined,
        Updated: ({ value, reason }) =>
          reason === "input-change"
            ? CommandMessage.RequestedInputValue({ inputValue: value })
            : undefined,
        Highlighted: ({ value, reason }) =>
          reason === "pointer"
            ? CommandMessage.ChangedActive({ value })
            : undefined,
        Settled: () => undefined
      },
      parts: (autocomplete) => {
        // Activating a command is distinct from editing its label. An exact match
        // does not change the text and therefore has no Updated event.
        const enabled = autocomplete.items.filter(item => item.disabled !== true)
        const active = enabled.find(item => item.value === model.active) ?? enabled[0]
        const choice = (value: string) => enabled.some(item => item.value === value)
          ? CommandMessage.PickedValue({ value })
          : undefined
        const shownItem = (value: string) =>
          autocomplete.items.some((item) => item.value === value)
        const shownGroup = (group: string) =>
          autocomplete.items.some((item) => item.group === group)

        const root = p.part("div", (b) =>
          b
            .class("review-desk-command")
            .attr("data-slot", COMMAND_SLOT))

        const input = p.part(autocomplete.input, (b) =>
          b
            .class("review-desk-command-input")
            .attr("data-slot", "command-input")
            .attr("aria-activedescendant", active && p.id("CommandOption", active.value))
            .attr("autofocus", "")
            .ref(CommandSearchInput)
            .on("keydown", event => {
              if (event.composing || event.alt || event.ctrl || event.meta || event.shift) return undefined
              if (event.key === "Enter") {
                return event.repeat || active === undefined
                  ? undefined
                  : choice(active.value)
              }
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return undefined
              if (enabled.length === 0) return undefined
              const current = active === undefined
                ? -1
                : enabled.findIndex(item => item.value === active.value)
              const direction = event.key === "ArrowDown" ? 1 : -1
              const index = current === -1
                ? direction === 1 ? 0 : enabled.length - 1
                : (current + direction + enabled.length) % enabled.length
              const next = enabled[index]
              return next === undefined || next.value === active?.value
                ? undefined
                : CommandMessage.ChangedActive({ value: next.value })
            }, { preventDefault: true }))

        const inputAddon = p.part("div", (b) =>
          b.on("click", CommandMessage.ClickedSearchIcon()))

        const list = p.part(autocomplete.list, (b) =>
          b
            .class("review-desk-command-list")
            .attr("data-slot", "command-list"))

        const empty = p.part(autocomplete.empty, (b) =>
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
          autocomplete.groupLabel,
          <Msg, R>(
            options: { readonly element: DivElement<Msg, R>; readonly group: string }
          ): DivElement<Msg, R> =>
            groupLabelStyle(autocomplete.groupLabel(options))
        )

        const group = View.wrapPart(
          autocomplete.group,
          <Msg, R>(
            options: { readonly element: DivElement<Msg, R>; readonly group: string }
          ): DivElement<Msg, R> =>
            groupStyle(
              autocomplete.group(options),
              !shownGroup(options.group)
            )
        )

        const itemStyle = p.part("div", (b, value: string) =>
          b
            .class("review-desk-command-item")
            .attr("data-slot", "command-item")
            .attr("id", p.id("CommandOption", value))
            .attr("data-highlighted", active?.value === value ? "" : undefined)
            .attr("hidden", shownItem(value) ? undefined : "")
            .on("click", () => choice(value)))

        const item = View.wrapPart(
          autocomplete.item,
          <Msg, R>(
            options: { readonly element: DivElement<Msg, R>; readonly value: string }
          ): DivElement<Msg, R> =>
            itemStyle(autocomplete.item(options), options.value)
        )

        return {
          query: model.query,
          root,
          input,
          inputAddon,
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
 * wraps the inline autocomplete input, shows the search icon addon and takes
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
        command.inputAddon(
          InputGroupAddon(h, "inline-start")
            .class("review-desk-command-input-addon")
        ).children(searchIcon(h))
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
