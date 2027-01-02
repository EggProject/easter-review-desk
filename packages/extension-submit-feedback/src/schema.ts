import { Schema } from "effect"
import { UiSchema } from "effect/ui"

/**
 * Every visible text of the submit feedback, already translated by the
 * caller. `sending` also names the busy spinner and `settingsFailed` reports
 * that the settings page could not be opened.
 */
export const SubmitFeedbackLabels = Schema.Struct({
  send: Schema.NonEmptyString,
  sending: Schema.NonEmptyString,
  pending: Schema.NonEmptyString,
  capturing: Schema.NonEmptyString,
  addMark: Schema.NonEmptyString,
  addServer: Schema.NonEmptyString,
  sent: Schema.NonEmptyString,
  open: Schema.NonEmptyString,
  settings: Schema.NonEmptyString,
  settingsFailed: Schema.NonEmptyString
})

export type SubmitFeedbackLabels = typeof SubmitFeedbackLabels.Type

/**
 * The translated choice error shown above the submit button. The parent
 * marks a missing Desk address and passes every other failure with its
 * translated message.
 */
export const SubmitFeedbackChoiceError = UiSchema.TaggedEnum({
  MissingDeskAddress: { message: Schema.NonEmptyString },
  Failure: { message: Schema.NonEmptyString }
})

export type SubmitFeedbackChoiceError = typeof SubmitFeedbackChoiceError.Type

/**
 * The outcome of the last submission: its receipt link on success, or the
 * translated failure message.
 */
export const SubmitFeedbackStatus = UiSchema.TaggedEnum({
  Success: { submissionsUrl: Schema.String },
  Error: { message: Schema.NonEmptyString }
})

export type SubmitFeedbackStatus = typeof SubmitFeedbackStatus.Type

/**
 * The part of the active tab draft the feedback reads: how many marks exist,
 * whether a submission or a mark capture is in progress, and the last
 * submission status.
 */
export const SubmitFeedbackDraft = Schema.Struct({
  markCount: Schema.Int,
  sending: Schema.Boolean,
  capturing: Schema.Boolean,
  status: Schema.optional(SubmitFeedbackStatus)
})

export type SubmitFeedbackDraft = typeof SubmitFeedbackDraft.Type

/**
 * Everything the parent controls in the submit feedback: the active tab
 * draft, the translated choice error, whether opening the settings page
 * failed, and the translated labels.
 */
export const SubmitFeedbackProps = Schema.Struct({
  draft: Schema.optional(SubmitFeedbackDraft),
  choicesError: Schema.optional(SubmitFeedbackChoiceError),
  settingsFailed: Schema.Boolean,
  labels: SubmitFeedbackLabels
})

export type SubmitFeedbackProps = typeof SubmitFeedbackProps.Type

/**
 * The intents the submit feedback reports to the parent. The parent performs
 * the submission and opens the options page in answer to them.
 */
export const SubmitFeedbackEvents = UiSchema.TaggedEnum({
  RequestedSubmit: {},
  RequestedOpenSettings: {}
})

export type SubmitFeedbackEvents = typeof SubmitFeedbackEvents.Type

export const SubmitFeedbackMessage = UiSchema.TaggedEnum({
  PressedSubmit: {},
  PressedOpenSettings: {}
})

export type SubmitFeedbackMessage = typeof SubmitFeedbackMessage.Type
