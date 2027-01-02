import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { isAssigned } from "@easter-review-desk/review-state/lib/submission-view"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@easter-review-desk/ui-card/card"

const CLASSES = {
  root: "review-desk-submission-card",
  single: "review-desk-submission-card-single",
  multiple: "review-desk-submission-card-multiple",
  header: "review-desk-submission-card-header",
  title: "review-desk-submission-card-title",
  url: "review-desk-submission-card-url",
  sent: "review-desk-submission-card-sent",
  content: "review-desk-submission-card-content",
  mark: "review-desk-submission-card-mark",
  picture: "review-desk-submission-card-picture",
  image: "review-desk-submission-card-image",
  outline: "review-desk-submission-card-outline",
  note: "review-desk-submission-card-note",
  footer: "review-desk-submission-card-footer"
} as const

const MARK_VARIABLE_PREFIX = "var(--mark-"

const percentage = (value: number): string => `${String(value * 100)}%`

/**
 * The localized texts of one submission card. `sent` and `assignPage` are
 * already formatted by the caller; `images` holds one alternative text per
 * mark in mark order.
 */
export const SubmissionCardLabels = Schema.Struct({
  sent: Schema.NonEmptyString,
  assign: Schema.NonEmptyString,
  assignPage: Schema.NonEmptyString,
  images: Schema.Array(Schema.NonEmptyString)
})

export type SubmissionCardLabels = typeof SubmissionCardLabels.Type

/**
 * Everything the card draws: the submission and its localized labels.
 */
export const SubmissionCardProps = Schema.Struct({
  submission: Submission,
  labels: SubmissionCardLabels
})

export type SubmissionCardProps = typeof SubmissionCardProps.Type

/**
 * The intent of a submission card: the caller opens the assign dialog for
 * the submission with this id.
 */
export const SubmissionCardEvents = UiSchema.TaggedEnum({
  RequestedAssign: { submissionId: Schema.String }
})

export type SubmissionCardEvents = typeof SubmissionCardEvents.Type

const SubmissionCardMessage = UiSchema.TaggedEnum({
  PressedAssign: {}
})

type SubmissionCardMessage = typeof SubmissionCardMessage.Type

/**
 * The card of one submission: its page title, address and sent time, each
 * mark picture with its marked frame and note, and either the assigned
 * session and issue badges or the assign button. The card starts no request:
 * pressing the assign button emits `RequestedAssign` with the submission id.
 */
export const SubmissionCard = Html.component({
  name: "SubmissionCard",
  props: SubmissionCardProps,
  model: Schema.Null,
  message: SubmissionCardMessage,
  events: SubmissionCardEvents
}).make({
  init: () => null,
  update: {
    PressedAssign: ($) =>
      $.emit(
        SubmissionCardEvents.RequestedAssign({
          submissionId: $.props.submission.id
        })
      )
  },
  view: (h) => {
    const { labels, submission } = h.props
    const marks = submission.marks
    const frameColor = MARK_VARIABLE_PREFIX + defaultMarkColor + ")"
    return Card(h)
      .class(CLASSES.root)
      .class(marks.length > 1 ? CLASSES.multiple : CLASSES.single)
      .children(
        CardHeader(h)
          .class(CLASSES.header)
          .children(
            CardTitle(h)
              .class(CLASSES.title)
              .children(submission.pageTitle),
            CardDescription(h)
              .class(CLASSES.url)
              .children(submission.pageUrl),
            CardDescription(h)
              .class(CLASSES.sent)
              .children(labels.sent)
          ),
        CardContent(h)
          .class(CLASSES.content)
          .children(
            marks.map((mark, index) =>
              h.figure.class(CLASSES.mark).children(
                h.div.class(CLASSES.picture).children(
                  h.img
                    .class(CLASSES.image)
                    .attrs({
                      src: mark.picture.src,
                      width: String(mark.picture.width),
                      height: String(mark.picture.height),
                      alt: labels.images[index] ?? ""
                    }),
                  h.div
                    .class(CLASSES.outline)
                    .attr("aria-hidden", "true")
                    .style({
                      left: percentage(mark.picture.x),
                      top: percentage(mark.picture.y),
                      width: percentage(mark.picture.w),
                      height: percentage(mark.picture.h),
                      borderColor: frameColor
                    })
                ),
                h.figcaption
                  .class(CLASSES.note)
                  .children(mark.note)
              )
            )
          ),
        CardFooter(h)
          .class(CLASSES.footer)
          .children(
            isAssigned(submission)
              ? [
                  submission.sessionId === undefined
                    ? undefined
                    : Badge(h, "secondary").children(
                        submission.sessionId
                      ),
                  submission.issueKey === undefined
                    ? undefined
                    : Badge(h, "secondary").children(submission.issueKey)
                ]
              : Button(h, {
                  onPress: SubmissionCardMessage.PressedAssign()
                })
                  .attr("data-slot", "button")
                  .attr("aria-haspopup", "dialog")
                  .attr("aria-label", labels.assignPage)
                  .children(labels.assign)
          )
      )
  }
})
