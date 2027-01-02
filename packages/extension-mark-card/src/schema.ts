import { MarkColor as MarkCardColor } from "@easter-review-desk/domain-schemas/mark"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"

export { MarkCardColor }

const KIND_ELEMENT = "element" as const
const KIND_AREA = "area" as const

/**
 * Recognizes one of the five mark colours. Use it before reading a selected
 * colour as a `MarkCardColor`.
 */
export const isMarkCardColor = (value: unknown): value is MarkCardColor =>
  Schema.is(MarkCardColor)(value)

/**
 * The part of a draft mark the card draws: its identifier, kind and
 * normalised rectangle, the captured picture, its natural size, the chosen
 * colour and the note.
 */
export const MarkCardItem = Schema.Struct({
  mark: Schema.Struct({
    id: Schema.NonEmptyString,
    kind: Schema.Literals([KIND_ELEMENT, KIND_AREA]),
    x: Schema.Finite,
    y: Schema.Finite,
    w: Schema.Finite,
    h: Schema.Finite
  }),
  dataUrl: Schema.NonEmptyString,
  width: Schema.Finite,
  height: Schema.Finite,
  color: MarkCardColor,
  note: Schema.String
})

export type MarkCardItem = typeof MarkCardItem.Type

/**
 * Every visible text of a mark card, already translated by the caller.
 * `heading`, `color`, `remove` and `image` include the mark position the
 * caller formats; the five colour names label the select options.
 */
export const MarkCardLabels = Schema.Struct({
  heading: Schema.NonEmptyString,
  color: Schema.NonEmptyString,
  remove: Schema.NonEmptyString,
  image: Schema.NonEmptyString,
  note: Schema.NonEmptyString,
  red: Schema.NonEmptyString,
  blue: Schema.NonEmptyString,
  green: Schema.NonEmptyString,
  yellow: Schema.NonEmptyString,
  purple: Schema.NonEmptyString
})

export type MarkCardLabels = typeof MarkCardLabels.Type

/**
 * Everything the parent controls on a mark card: the mark item, the
 * translated labels and whether a submission is in progress.
 */
export const MarkCardProps = Schema.Struct({
  item: MarkCardItem,
  sending: Schema.Boolean,
  labels: MarkCardLabels
})

export type MarkCardProps = typeof MarkCardProps.Type

/**
 * The intents a mark card reports to the parent. Every event carries the
 * card's mark identifier; a colour change and a note change also carry the
 * new value.
 */
export const MarkCardEvents = UiSchema.TaggedEnum({
  RequestedColorChange: { id: Schema.NonEmptyString, color: MarkCardColor },
  RequestedNoteChange: { id: Schema.NonEmptyString, note: Schema.String },
  RequestedRemove: { id: Schema.NonEmptyString }
})

export type MarkCardEvents = typeof MarkCardEvents.Type

export const MarkCardMessage = UiSchema.TaggedEnum({
  RequestedOpenColorSelect: {},
  RequestedCloseColorSelect: {},
  PickedColor: { color: MarkCardColor },
  EditedNote: { note: Schema.String },
  PressedRemove: {}
})

export type MarkCardMessage = typeof MarkCardMessage.Type
