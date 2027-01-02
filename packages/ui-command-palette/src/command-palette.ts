import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { DialogDismissReason } from "effect/ui/kit"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from "@easter-review-desk/ui-command/command"

const REVIEWS_GROUP = "reviews"
const DECISIONS_GROUP = "decisions"
const DESTINATIONS_GROUP = "destinations"

/**
 * The localized texts of the command palette. The package carries no
 * translations of its own.
 */
export const CommandPaletteLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  placeholder: Schema.NonEmptyString,
  list: Schema.NonEmptyString,
  empty: Schema.NonEmptyString,
  items: Schema.NonEmptyString,
  waiting: Schema.NonEmptyString,
  decisions: Schema.NonEmptyString,
  jump: Schema.NonEmptyString
})
export type CommandPaletteLabels = typeof CommandPaletteLabels.Type

/**
 * A review shown in the palette: when the query is empty these are the
 * waiting reviews in their display order, and while searching they are the
 * caller's matching results.
 */
export const CommandPaletteReview = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.String
})
export type CommandPaletteReview = typeof CommandPaletteReview.Type

/**
 * A decision matching the search, with the already translated option label.
 */
export const CommandPaletteDecision = Schema.Struct({
  id: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
  reviewTitle: Schema.String
})
export type CommandPaletteDecision = typeof CommandPaletteDecision.Type

/**
 * A destination the palette jumps to while the query is empty. `value` is the
 * caller's screen key and `label` its translated name.
 */
export const CommandPaletteDestination = Schema.Struct({
  value: Schema.NonEmptyString,
  label: Schema.NonEmptyString
})
export type CommandPaletteDestination = typeof CommandPaletteDestination.Type

export const CommandPaletteProps = Schema.Struct({
  open: Schema.Boolean,
  paletteKey: Schema.NonEmptyString,
  labels: CommandPaletteLabels,
  reviews: Schema.Array(CommandPaletteReview),
  decisions: Schema.Array(CommandPaletteDecision),
  destinations: Schema.Array(CommandPaletteDestination)
})
export type CommandPaletteProps = typeof CommandPaletteProps.Type

/**
 * The palette's typed events. The parent follows the search text, decides
 * whether the palette opens or closes, and navigates on the pick events.
 * Closing through `RequestedOpenChange` with `false`, `RequestedClose` or a
 * pick event clears the caller's query as the original palette did.
 */
export const CommandPaletteEvents = UiSchema.TaggedEnum({
  QueryChanged: { query: Schema.String },
  RequestedOpenChange: { open: Schema.Boolean },
  RequestedClose: { reason: DialogDismissReason },
  PickedReview: { reviewId: Schema.NonEmptyString },
  PickedDecision: { decisionId: Schema.NonEmptyString },
  PickedDestination: { destination: Schema.NonEmptyString },
  Settled: { open: Schema.Boolean }
})
export type CommandPaletteEvents = typeof CommandPaletteEvents.Type

const CommandPaletteMessage = UiSchema.TaggedEnum({
  QueryChangedInPalette: { query: Schema.String },
  PressedPaletteShortcut: {},
  RequestedClosePalette: { reason: DialogDismissReason },
  SettledPalette: { open: Schema.Boolean },
  PickedPaletteItem: { value: Schema.String },
  ClosedPalette: {}
})

const CommandPaletteModel = Schema.Struct({
  query: Schema.String
})

const REVIEW_PREFIX = "review:"
const DECISION_PREFIX = "decision:"
const DESTINATION_PREFIX = "destination:"

/**
 * The command palette of Review Desk. It composes the shared `Command` and
 * `CommandDialog` of `@easter-review-desk/ui-command` and keeps the original
 * behavior: the palette toggles on Command/Control plus the configured key,
 * Escape leaves the search text and the screen as they are, every other
 * close request and every pick is reported to the parent, and closing resets
 * the search text. The caller performs the search and supplies the translated
 * labels and result lists.
 */
export const CommandPalette = Html.component({
  name: "CommandPalette",
  props: CommandPaletteProps,
  model: CommandPaletteModel,
  message: CommandPaletteMessage,
  events: CommandPaletteEvents
}).make({
  init: () => ({ query: "" }),
  onPropsChange: (props, previous) =>
    previous.open && !props.open
      ? CommandPaletteMessage.ClosedPalette()
      : undefined,
  update: {
    QueryChangedInPalette: ($, { query }) =>
      $.model.query === query
        ? $.model
        : $.evolve({ query }).emit(
          CommandPaletteEvents.QueryChanged({ query })
        ),
    PressedPaletteShortcut: ($) =>
      $.emit(
        CommandPaletteEvents.RequestedOpenChange({ open: !$.props.open })
      ),
    RequestedClosePalette: ($, { reason }) =>
      reason === "escape-key"
        ? $.model
        : $.emit(CommandPaletteEvents.RequestedClose({ reason })),
    SettledPalette: ($, { open }) =>
      $.emit(CommandPaletteEvents.Settled({ open })),
    PickedPaletteItem: ($, { value }) => {
      if (value.startsWith(REVIEW_PREFIX)) {
        return $.emit(
          CommandPaletteEvents.PickedReview({
            reviewId: value.slice(REVIEW_PREFIX.length)
          })
        )
      }
      if (value.startsWith(DECISION_PREFIX)) {
        return $.emit(
          CommandPaletteEvents.PickedDecision({
            decisionId: value.slice(DECISION_PREFIX.length)
          })
        )
      }
      if (value.startsWith(DESTINATION_PREFIX)) {
        return $.emit(
          CommandPaletteEvents.PickedDestination({
            destination: value.slice(DESTINATION_PREFIX.length)
          })
        )
      }
      return $.model
    },
    ClosedPalette: ($) =>
      $.model.query === "" ? $.model : $.evolve({ query: "" })
  },
  subscriptions: ({ props }) => [
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, meta, ctrl, alt }) =>
        (meta || ctrl) &&
        !alt &&
        key.toLowerCase() === props.paletteKey.toLowerCase()
          ? CommandPaletteMessage.PressedPaletteShortcut()
          : undefined,
      { preventDefault: true }
    )
  ],
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const searching = model.query.trim().length > 0
    const reviewItems = props.reviews.map((review) => ({
      value: REVIEW_PREFIX + review.id,
      label: review.title,
      group: REVIEWS_GROUP
    }))
    const decisionItems = searching
      ? props.decisions.map((decision) => ({
          value: DECISION_PREFIX + decision.id,
          label:
            decision.id + " " + decision.label + " " + decision.reviewTitle,
          group: DECISIONS_GROUP
        }))
      : []
    const destinationItems = searching
      ? []
      : props.destinations.map((destination) => ({
          value: DESTINATION_PREFIX + destination.value,
          label: destination.label,
          group: DESTINATIONS_GROUP
        }))
    const items = [...reviewItems, ...decisionItems, ...destinationItems]
    const noResults =
      searching && props.reviews.length === 0 && props.decisions.length === 0
    return CommandDialog(h, {
      props: {
        open: props.open,
        title: labels.title,
        description: labels.description
      },
      onEmit: {
        RequestedClose: ({ reason }) =>
          CommandPaletteMessage.RequestedClosePalette({ reason }),
        Settled: ({ open }) =>
          CommandPaletteMessage.SettledPalette({ open })
      },
      children: Command(h, {
        props: { items, filter: "none" },
        onEmit: {
          QueryChanged: ({ query }) =>
            CommandPaletteMessage.QueryChangedInPalette({ query }),
          Picked: ({ value }) =>
            CommandPaletteMessage.PickedPaletteItem({ value })
        },
        view: (command) => {
          const listContent = [
            ...(noResults
              ? [CommandEmpty(h, command).children(labels.empty)]
              : []),
            ...(props.reviews.length > 0
              ? [
                  CommandGroup(h, command, {
                    group: REVIEWS_GROUP,
                    heading: searching ? labels.items : labels.waiting
                  }).children(
                    props.reviews.map((review) =>
                      CommandItem(h, command, {
                        value: REVIEW_PREFIX + review.id
                      }).children(review.title)
                    )
                  )
                ]
              : []),
            ...(searching && props.decisions.length > 0
              ? [
                  CommandGroup(h, command, {
                    group: DECISIONS_GROUP,
                    heading: labels.decisions
                  }).children(
                    props.decisions.map((decision) =>
                      CommandItem(h, command, {
                        value: DECISION_PREFIX + decision.id
                      }).children(
                        decision.id +
                          " " +
                          decision.label +
                          " " +
                          decision.reviewTitle
                      )
                    )
                  )
                ]
              : []),
            ...(!searching && props.destinations.length > 0
              ? [
                  CommandGroup(h, command, {
                    group: DESTINATIONS_GROUP,
                    heading: labels.jump
                  }).children(
                    props.destinations.map((destination) =>
                      CommandItem(h, command, {
                        value: DESTINATION_PREFIX + destination.value
                      }).children(destination.label)
                    )
                  )
                ]
              : [])
          ]
          return command.root(h.div).children(
            CommandInput(h, command, { placeholder: labels.placeholder }),
            CommandList(h, command, { label: labels.list }).children(
              listContent
            )
          )
        }
      })
    })
  }
})
