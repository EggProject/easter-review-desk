import { Alert, AlertStatusIcon, AlertDescription, AlertTitle } from "@easter-review-desk/ui-alert/alert"
import { Button } from "@easter-review-desk/ui-button/button"
import { Spinner } from "@easter-review-desk/ui-spinner/spinner"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const CLASSES = {
  settings: "review-desk-submit-feedback-settings",
  settingsButton: "review-desk-submit-feedback-settings-button",
  root: "review-desk-submit-feedback",
  alerts: "review-desk-submit-feedback-alerts",
  choicesAlert: "review-desk-submit-feedback-choices-alert",
  submit: "review-desk-submit-feedback-submit",
  spinner: "review-desk-submit-feedback-spinner",
  reason: "review-desk-submit-feedback-reason"
} as const

const SUBMIT_SLOT = "submit"

/**
 * Every visible text of the submit feedback, already translated by the
 * caller. `loading` names the busy spinner and `settingsFailed` reports that
 * the settings page could not be opened.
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
  settingsFailed: Schema.NonEmptyString,
  loading: Schema.NonEmptyString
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

const SubmitFeedbackMessage = UiSchema.TaggedEnum({
  PressedSubmit: {},
  PressedOpenSettings: {}
})

type SubmitFeedbackMessage = typeof SubmitFeedbackMessage.Type

const SEND_OUTLINE = "M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z"
const SEND_FOLD = "M20.7 3.3 9.34 14.66"
const SETTINGS_OUTLINE = "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"
const SETTINGS_CENTER = { cx: "12", cy: "12", r: "3" } as const
const LINK_RELATION = "noopener noreferrer"
const ICON_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const icon = <Message>(h: Html.Tags<Message>) => h.svg.attrs(ICON_ATTRIBUTES)

const sendIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", "inline-start")
    .children(
      h.path.attr("d", SEND_OUTLINE),
      h.path.attr("d", SEND_FOLD)
    )

const settingsIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", "inline-start")
    .children(
      h.path.attr("d", SETTINGS_OUTLINE),
      h.circle.attrs(SETTINGS_CENTER)
    )

const disabledReason = (
  props: SubmitFeedbackProps
): string | undefined => {
  if (props.draft?.sending === true) return props.labels.pending
  if (props.draft?.capturing === true) return props.labels.capturing
  if (props.draft === undefined || props.draft.markCount <= 0) {
    return props.labels.addMark
  }
  if (props.choicesError?._tag === "MissingDeskAddress") {
    return props.labels.addServer
  }
  return undefined
}

const settingsBlock = (
  h: Html.Tags<SubmitFeedbackMessage>,
  labels: SubmitFeedbackLabels,
  failed: boolean
) =>
  h.div
    .class(CLASSES.settings)
    .children(
      Button(h, {
        variant: "outline",
        onPress: SubmitFeedbackMessage.PressedOpenSettings()
      })
        .attr("data-slot", "button")
        .class(CLASSES.settingsButton)
        .children(settingsIcon(h), labels.settings),
      failed
        ? AlertDescription(h).children(labels.settingsFailed)
        : undefined
    )

/**
 * The submission feedback of the extension side panel. It shows the choice
 * error, the missing desk address with its settings button, the submission
 * errors and the success link above the submit button, keeps the pending
 * disable reason in the original priority and reports submit and settings
 * presses as typed events. Every text and error message comes from the
 * parent already translated; the interface never asks for an API key.
 */
export const SubmitFeedback = Html.component({
  name: "SubmitFeedback",
  props: SubmitFeedbackProps,
  model: Schema.Null,
  message: SubmitFeedbackMessage,
  events: SubmitFeedbackEvents
}).make({
  init: () => null,
  update: {
    PressedSubmit: ($) => $.emit(SubmitFeedbackEvents.RequestedSubmit()),
    PressedOpenSettings: ($) =>
      $.emit(SubmitFeedbackEvents.RequestedOpenSettings())
  },
  view: (h) => {
    const { choicesError, draft, labels, settingsFailed } = h.props
    const sending = draft?.sending === true
    const status = draft?.status
    const reason = disabledReason(h.props)
    const hasMarks = draft !== undefined && draft.markCount > 0
    const showChoices =
      choicesError !== undefined && choicesError._tag === "MissingDeskAddress"
    return h.footer
      .class(CLASSES.root)
      .children(
        choicesError !== undefined || status !== undefined
          ? h.div
              .class(CLASSES.alerts)
              .children(
                choicesError !== undefined
                  ? Alert(h, "danger")
                      .class(CLASSES.choicesAlert)
                      .attr("data-choices-status", "error")
                      .children(
                        AlertStatusIcon(h, "error"),
                        AlertDescription(h).children(choicesError.message),
                        showChoices
                          ? settingsBlock(h, labels, settingsFailed)
                          : undefined
                      )
                  : undefined,
                status !== undefined && status._tag === "Error"
                  ? Alert(h, "destructive")
                      .attr("data-submit-status", "error")
                      .children(
                        AlertStatusIcon(h, "error"),
                        AlertDescription(h).children(status.message)
                      )
                  : undefined,
                status !== undefined && status._tag === "Success"
                  ? Alert(h)
                      .attr("role", "status")
                      .attr("data-submit-status", "success")
                      .children(
                        AlertStatusIcon(h, "success"),
                        AlertTitle(h).children(labels.sent),
                        AlertDescription(h).children(
                          h.a
                            .attr("href", status.submissionsUrl)
                            .attr("target", "_blank")
                            .attr("rel", LINK_RELATION)
                            .children(labels.open)
                        )
                      )
                  : undefined
              )
          : undefined,
        Button(h, {
          variant: hasMarks ? "default" : "outline",
          onPress: SubmitFeedbackMessage.PressedSubmit(),
          props: { type: "button", disabled: reason !== undefined }
        })
          .attr("data-slot", SUBMIT_SLOT)
          .attr(
            "aria-describedby",
            reason === undefined ? undefined : "submit-reason"
          )
          .class(CLASSES.submit)
          .children(
            sending
              ? Spinner(h, labels.loading)
                  .attr("aria-hidden", "true")
                  .attr("data-icon", "inline-start")
                  .class(CLASSES.spinner)
              : sendIcon(h),
            sending ? labels.sending : labels.send
          ),
        reason === undefined
          ? undefined
          : h.p
              .class(CLASSES.reason)
              .attr("id", "submit-reason")
              .children(reason)
      )
  }
})
