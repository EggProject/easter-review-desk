import { Schema } from "effect"
import { UiSchema } from "effect/ui"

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

export const TargetSelectMessage = UiSchema.TaggedEnum({
  RequestedOpenTargetSelect: {},
  RequestedCloseTargetSelect: {},
  PickedTarget: { value: Schema.String }
})

export type TargetSelectMessage = typeof TargetSelectMessage.Type
