import { Alert, AlertStatusIcon, AlertDescription, AlertTitle } from "@easter-review-desk/ui-alert/alert"
import { Button } from "@easter-review-desk/ui-button/button"
import { Spinner } from "@easter-review-desk/ui-spinner/spinner"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { sendIcon, settingsIcon } from "./icons.ts"
import {
  SubmitFeedbackEvents,
  SubmitFeedbackLabels,
  SubmitFeedbackMessage,
  SubmitFeedbackProps
} from "./schema.ts"

export {
  SubmitFeedbackChoiceError,
  SubmitFeedbackDraft,
  SubmitFeedbackEvents,
  SubmitFeedbackLabels,
  SubmitFeedbackProps,
  SubmitFeedbackStatus
} from "./schema.ts"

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
const LINK_RELATION = "noopener noreferrer"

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
              ? Spinner(h, labels.sending)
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
