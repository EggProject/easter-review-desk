import { Field, FieldError, FieldLabel } from "@easter-review-desk/ui-field/field"
import { Select } from "@easter-review-desk/ui-select/select"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const CLASSES = {
  root: "review-desk-target-select",
  control: "review-desk-target-select-control",
  trigger: "review-desk-target-select-trigger"
} as const

const ERROR_SUFFIX = "-error"
const TARGET_GROUP = "targets"

/**
 * The translated texts of a target select: the option that clears the
 * selection and the error shown while the saved target is no longer offered.
 */
export const TargetSelectLabels = Schema.Struct({
  none: Schema.NonEmptyString,
  unavailable: Schema.NonEmptyString
})

export type TargetSelectLabels = typeof TargetSelectLabels.Type

/**
 * Everything the parent controls on a target select: the control id and
 * label, the offered choices in order, the saved value, the translated
 * labels and whether the control is disabled.
 */
export const TargetSelectProps = Schema.Struct({
  id: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
  choices: Schema.Array(Schema.String),
  value: Schema.String,
  labels: TargetSelectLabels,
  disabled: Schema.Boolean
})

export type TargetSelectProps = typeof TargetSelectProps.Type

/**
 * The intents a target select reports to the parent. `Selected` carries the
 * chosen target, or an empty string when the clear option is chosen.
 */
export const TargetSelectEvents = UiSchema.TaggedEnum({
  Selected: { value: Schema.String }
})

export type TargetSelectEvents = typeof TargetSelectEvents.Type

const TargetSelectMessage = UiSchema.TaggedEnum({
  RequestedOpenTargetSelect: {},
  RequestedCloseTargetSelect: {},
  PickedTarget: { value: Schema.String }
})

const none = "none"
const choicePrefix = "id:"
const choiceValue = (target: string) =>
  target === "" ? none : choicePrefix + target
const choiceOf = (picked: string) =>
  picked === none ? "" : picked.slice(choicePrefix.length)

/**
 * The target select of the Chrome extension side panel. It renders a shared
 * field and select, keeps the empty selection and a saved choice that is no
 * longer offered, preserves the caller's choice order, disables the missing
 * saved choice and links its error through `aria-invalid` and
 * `aria-describedby`. The caller owns the value, every label and the
 * disabled flag; choosing an option emits `TargetSelectEvents.Selected`.
 */
export const TargetSelect = Html.component({
  name: "TargetSelect",
  props: TargetSelectProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: TargetSelectMessage,
  events: TargetSelectEvents
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenTargetSelect: ($) => $.evolve({ open: true }),
    RequestedCloseTargetSelect: ($) => $.evolve({ open: false }),
    PickedTarget: ($, { value }) =>
      $.emit(TargetSelectEvents.Selected({ value: choiceOf(value) }))
  },
  view: (h, model) => {
    const { choices, disabled, id, label, labels, value } = h.props
    const selected = choiceValue(value)
    const unavailable = value !== "" && !choices.includes(value)
    // Keep the missing saved choice in the list until the user picks another.
    const options = unavailable ? [value, ...choices] : choices
    const items = [
      { value: none, label: labels.none },
      ...options.map((choice) => {
        const encoded = choiceValue(choice)
        return unavailable && encoded === selected
          ? { value: encoded, label: choice, disabled: true }
          : { value: encoded, label: choice }
      })
    ]
    const errorId = id + ERROR_SUFFIX
    return Field(h, { disabled, invalid: unavailable })
      .class(CLASSES.root)
      .children(
        FieldLabel(h, { htmlFor: id }).children(label),
        Select(h, {
          props: {
            id,
            open: model.open,
            items,
            value: selected,
            disabled
          },
          onEmit: {
            RequestedOpen: () =>
              TargetSelectMessage.RequestedOpenTargetSelect(),
            RequestedClose: () =>
              TargetSelectMessage.RequestedCloseTargetSelect(),
            Picked: ({ value: picked }) =>
              typeof picked === "string"
                ? TargetSelectMessage.PickedTarget({ value: picked })
                : undefined,
            Settled: () => undefined
          },
          view: (select) =>
            h.div.class(CLASSES.control).children(
              select
                .trigger({
                  element: h.button.class(
                    CLASSES.trigger
                  )
                })
                .attrs({
                  "aria-invalid": unavailable ? "true" : undefined,
                  "aria-describedby": unavailable ? errorId : undefined
                })
                .children(select.value(h.span)),
              select.portal(h.div).children(
                select.content(h.div).children(
                  select.scrollUpButton({ element: h.div }),
                  select.list(h.div).children(
                    select
                      .group({ element: h.div, group: TARGET_GROUP })
                      .children(
                        select
                          .groupLabel({ element: h.div, group: TARGET_GROUP })
                          .attr("hidden", ""),
                        items.map((item) =>
                          select
                            .item({ element: h.div, value: item.value })
                            .children(
                              select.itemText(h.div).children(item.label),
                              select.itemIndicator({
                                element: h.span,
                                value: item.value
                              })
                            )
                        )
                      )
                  ),
                  select.scrollDownButton({ element: h.div })
                )
              )
            )
        }),
        unavailable
          ? FieldError(h, { children: labels.unavailable })?.attr(
              "id",
              errorId
            )
          : undefined
      )
  }
})
