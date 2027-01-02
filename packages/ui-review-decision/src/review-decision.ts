import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Outcome, Review } from "@easter-review-desk/domain-schemas/review"
import { Alert, AlertDescription, AlertTitle } from "@easter-review-desk/ui-alert/alert"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import { DecisionNotes } from "@easter-review-desk/ui-decision-text/decision-text"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet
} from "@easter-review-desk/ui-field/field"
import { RadioGroup } from "@easter-review-desk/ui-radio-group/radio-group"
import { Textarea } from "@easter-review-desk/ui-textarea/textarea"
import {
  ReviewDraftProvider,
  ReviewDraftProviderMessage,
  useReviewDraft
} from "@easter-review-desk/ui-review-draft/review-draft"
import {
  decisionProblem,
  outcomeLabel,
  ReviewOutcomeLabels
} from "./summary.ts"

export {
  decisionProblem,
  outcomeLabel,
  ReviewOutcomeLabels
} from "./summary.ts"
const IDENTIFIERS = {
  options: "options",
  note: "note",
  option: "option",
  optionLabel: "option-label",
  optionDescription: "option-description"
} as const
const REJECTION_VARIANT = "destructive"
const CLASSES = {
  summary: "review-desk-review-decision-summary",
  summaryDescription: "review-desk-review-decision-summary-description",
  form: "review-desk-review-decision-form",
  actions: "review-desk-review-decision-actions",
  reject: "review-desk-review-decision-reject"
} as const

export type { DecisionProblem, DecisionProblemInput } from "./summary.ts"

/**
 * The localized texts the caller supplies to the decision panel. The package
 * carries no translations.
 */
export const ReviewDecisionLabels = Schema.Struct({
  options: Schema.NonEmptyString,
  recommended: Schema.NonEmptyString,
  comment: Schema.NonEmptyString,
  accept: Schema.NonEmptyString,
  change: Schema.NonEmptyString,
  reject: Schema.NonEmptyString,
  optionHint: Schema.NonEmptyString,
  noteHint: Schema.NonEmptyString,
  outcomes: ReviewOutcomeLabels
})
export type ReviewDecisionLabels = typeof ReviewDecisionLabels.Type

/**
 * The localized lines of the decision summary shown after a decision exists:
 * the chosen option, the notes and the waiting time. The caller builds them
 * from the decision and the active language.
 */
export const ReviewDecisionSummary = Schema.Struct({
  choice: Schema.NonEmptyString,
  notes: Schema.Array(Schema.NonEmptyString),
  waiting: Schema.NonEmptyString
})
export type ReviewDecisionSummary = typeof ReviewDecisionSummary.Type

export const ReviewDecisionProps = Schema.Struct({
  review: Review,
  labels: ReviewDecisionLabels,
  statusLabel: Schema.NonEmptyString,
  decision: Schema.optional(Decision),
  summary: Schema.optional(ReviewDecisionSummary),
  sending: Schema.optional(Schema.Boolean),
  blocked: Schema.optional(Schema.Boolean)
})
export type ReviewDecisionProps = typeof ReviewDecisionProps.Type

/**
 * The parent receives the decision intent: the outcome, the trimmed note and,
 * for an accepted outcome, the selected option's id. It also receives every
 * change of the comment text, including the empty text when the panel clears
 * its draft on leaving `waiting-user`, on another review or on a new round, so
 * the parent can report the non-blank note to the leave guard. The package
 * sends no network request itself.
 */
export const ReviewDecisionEvents = UiSchema.TaggedEnum({
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  },
  ChangedNote: { note: Schema.String }
})
export type ReviewDecisionEvents = typeof ReviewDecisionEvents.Type

const ReviewDecisionMessage = UiSchema.TaggedEnum({
  PickedOption: { optionId: Schema.String },
  ChangedOptionFocus: { focused: Schema.Boolean },
  ChangedNote: { note: Schema.String },
  ConfirmedDecision: { outcome: Outcome },
  ChangedReview: {}
})

const ReviewDecisionModel = Schema.Struct({
  note: Schema.String
})

const lastRoundKey = (review: Review): string => {
  const last = review.rounds[review.rounds.length - 1]
  return `${String(review.rounds.length)}:${
    last === undefined ? "" : String(last.n)
  }`
}

const resetsNote = (review: Review, previous: Review): boolean =>
  review.id !== previous.id ||
  (previous.status === "waiting-user" && review.status !== "waiting-user") ||
  lastRoundKey(review) !== lastRoundKey(previous)

const requestedDecision = (
  review: Review,
  outcome: Outcome,
  optionId: string | undefined,
  note: string
): ReviewDecisionEvents | undefined => {
  const problem = outcome === "rejected"
    ? decisionProblem(review, { outcome, note })
    : decisionProblem(review, { outcome, optionId, note })
  if (problem !== undefined) return undefined
  const option = outcome === "rejected"
    ? undefined
    : review.options.find((entry) => entry.id === optionId)
  return ReviewDecisionEvents.RequestedDecision({
    outcome,
    note: note.trim(),
    ...(option === undefined ? {} : { optionId: option.id })
  })
}

/**
 * The decision panel of one review. While the review waits for the user it
 * renders the option radio group, the comment field, the three decision
 * buttons and their hints; every option and comment edit is kept in the
 * component and the selected option lives in the nearest
 * `ReviewDraftProvider`. Every comment edit is reported as `ChangedNote`; the
 * note stays while the same decision is shown and resets to empty, reporting
 * `ChangedNote` with an empty text, when the review changes, the status leaves
 * `waiting-user` or a new round arrives. A confirmed decision is reported as
 * `RequestedDecision`; the parent records it. For every other status it shows
 * the outcome and the supplied decision summary. The panel starts no network
 * request.
 */
export const ReviewDecision = Html.component({
  name: "ReviewDecision",
  props: ReviewDecisionProps,
  model: ReviewDecisionModel,
  message: ReviewDecisionMessage,
  events: ReviewDecisionEvents,
  reads: { reviewDraft: ReviewDraftProvider },
  // After Back, start with an empty comment instead of restoring a draft of
  // the screen the reviewer left.
  restore: false
}).make({
  init: () => ({ note: "" }),
  onPropsChange: (props, previous) =>
    resetsNote(props.review, previous.review)
      ? ReviewDecisionMessage.ChangedReview()
      : undefined,
  update: {
    ChangedOptionFocus: ($, { focused }) =>
      $.send(ReviewDraftProvider, ReviewDraftProviderMessage.ChangedOptionFocus({ focused })),
    PickedOption: ($, { optionId }) =>
      $.send(
        ReviewDraftProvider,
        ReviewDraftProviderMessage.SelectedOption({ optionId })
      ),
    ChangedNote: ($, { note }) =>
      $.evolve({ note }).emit(ReviewDecisionEvents.ChangedNote({ note })),
    ChangedReview: ($) =>
      $.model.note === ""
        ? $.model
        : $.evolve({ note: "" }).emit(
            ReviewDecisionEvents.ChangedNote({ note: "" })
          ),
    ConfirmedDecision: ($, { outcome }) => {
      if ($.props.sending === true || $.props.blocked === true) return $.model
      const optionId = $.reads.reviewDraft.optionId ?? undefined
      const request = requestedDecision(
        $.props.review,
        outcome,
        optionId,
        $.model.note
      )
      return request === undefined ? $.model : $.emit(request)
    }
  },
  view: (h, model) => {
    const review = h.props.review
    const labels = h.props.labels

    if (review.status !== "waiting-user") {
      const decision = h.props.decision !== undefined &&
          h.props.decision.id === review.decisionId
        ? h.props.decision
        : undefined
      return Alert(h)
        .class(CLASSES.summary)
        .children(
          AlertTitle(h).children(
            decision === undefined
              ? (review.decisionId ?? h.props.statusLabel)
              : outcomeLabel(decision.outcome, labels.outcomes)
          ),
          decision !== undefined && h.props.summary !== undefined
            ? AlertDescription(h)
              .class(CLASSES.summaryDescription)
              .children(
                h.div.children(h.props.summary.choice),
                DecisionNotes(h, h.props.summary.notes),
                h.div.children(h.props.summary.waiting)
              )
            : undefined
        )
    }

    const sending = h.props.sending === true
    const blocked = h.props.blocked === true
    const draft = useReviewDraft(h)
    const optionId = draft.optionId ?? undefined
    const acceptedProblem = decisionProblem(review, {
      outcome: "accepted",
      optionId,
      note: model.note
    })
    const changesProblem = decisionProblem(review, {
      outcome: "accepted-with-changes",
      optionId,
      note: model.note
    })
    const rejectedProblem = decisionProblem(review, {
      outcome: "rejected",
      note: model.note
    })
    const missingOption = acceptedProblem === "option"
    const missingNote = rejectedProblem === "note"
    const optionsLegendId = h.id(IDENTIFIERS.options)
    const noteId = h.id(IDENTIFIERS.note)
    const actionsDisabled = sending || blocked

    return FieldGroup(h)
      .class(CLASSES.form)
      .children(
        review.options.length > 0
          ? FieldSet(h).children(
              FieldLegend(h).attr("id", optionsLegendId).children(labels.options),
              RadioGroup(h, {
                props: {
                  value: draft.optionId,
                  items: review.options.map((option) => ({ value: option.id }))
                },
                onEmit: {
                  Picked: ({ value }) =>
                    ReviewDecisionMessage.PickedOption({ optionId: value })
                },
                view: (group) =>
                  group
                    .root(
                      h.div.attr("aria-labelledby", optionsLegendId)
                        .on("focusin", ReviewDecisionMessage.ChangedOptionFocus({ focused: true }))
                        .on("focusout", ({ within }) =>
                          ReviewDecisionMessage.ChangedOptionFocus({ focused: within })
                        )
                    )
                    .children(
                      review.options.map((option) => {
                        const id = h.id(IDENTIFIERS.option, option.id)
                        const labelId = h.id(IDENTIFIERS.optionLabel, option.id)
                        const descriptionId = h.id(IDENTIFIERS.optionDescription, option.id)
                        return Field(h, { orientation: "horizontal" })
                          .key(option.id)
                          .children(
                            group
                              .radio({
                                element: h.button
                                  .attr("id", id)
                                  .attr("aria-labelledby", labelId)
                                  .attr("aria-describedby", descriptionId),
                                value: option.id
                              })
                              .children(
                                group.indicator({
                                  element: h.span.class(),
                                  value: option.id
                                })
                              ),
                            FieldContent(h).children(
                              FieldLabel(h, { htmlFor: id })
                                .attr("id", labelId)
                                .children(
                                  option.label,
                                  option.recommended
                                    ? Badge(h, "secondary").children(
                                      labels.recommended
                                    )
                                    : undefined
                                ),
                              FieldDescription(h)
                                .attr("id", descriptionId)
                                .children(option.description)
                            )
                          )
                      })
                    )
              })
            )
          : undefined,
        Field(h, { disabled: sending }).children(
          FieldLabel(h, { htmlFor: noteId }).children(labels.comment),
          Textarea(h, {
            props: { value: model.note, disabled: sending },
            onUpdate: ({ value }) =>
              ReviewDecisionMessage.ChangedNote({ note: value })
          }).attr("id", noteId)
        ),
        h.div.class(CLASSES.actions).children(
          Button(h, {
            props: actionsDisabled || acceptedProblem !== undefined
              ? { disabled: true }
              : undefined,
            onPress: ReviewDecisionMessage.ConfirmedDecision({ outcome: "accepted" })
          }).children(labels.accept),
          Button(h, {
            variant: "outline",
            props: actionsDisabled || changesProblem !== undefined
              ? { disabled: true }
              : undefined,
            onPress: ReviewDecisionMessage.ConfirmedDecision({
              outcome: "accepted-with-changes"
            })
          }).children(labels.change),
          Button(h, {
            variant: "outline",
            props: actionsDisabled || rejectedProblem !== undefined
              ? { disabled: true }
              : undefined,
            onPress: ReviewDecisionMessage.ConfirmedDecision({ outcome: "rejected" })
          })
            .class(CLASSES.reject)
            .attr("data-variant", REJECTION_VARIANT)
            .children(labels.reject)
        ),
        missingOption || missingNote
          ? h.p.children(
              missingOption ? h.span.children(labels.optionHint) : undefined,
              missingOption && missingNote ? " " : undefined,
              missingNote ? h.span.children(labels.noteHint) : undefined
            )
          : undefined
      )
  }
})
