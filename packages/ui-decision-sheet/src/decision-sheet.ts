import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { DialogDismissReason } from "effect/ui/kit"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { decisionThumbnail } from "@easter-review-desk/review-state/components/decisions/decision-thumbnail"
import {
  ArchivedThumbnail,
  ArchivedThumbnailSvg
} from "@easter-review-desk/ui-archived-thumbnail/archived-thumbnail"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import { DecisionNotes } from "@easter-review-desk/ui-decision-text/decision-text"
import {
  ReviewOutcomeLabels,
  outcomeLabel
} from "@easter-review-desk/ui-review-decision/review-decision"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import {
  Sheet,
  SheetFooter,
  SheetHeader
} from "@easter-review-desk/ui-sheet/sheet"

const CLOSE_ICON_CLASS = "lucide lucide-x"
const SVG_NAMESPACE = "http://www.w3.org/2000/svg"
const HOST_CLASS = "review-desk-decision-sheet-host"
const CLOSE_VARIANT = "ghost"
const CLOSE_SIZE = "icon-sm"

const CLASSES = {
  root: "review-desk-decision-sheet",
  header: "review-desk-decision-sheet-header",
  scroll: "review-desk-decision-sheet-scroll",
  details: "review-desk-decision-sheet-details",
  meta: "review-desk-decision-sheet-meta",
  label: "review-desk-decision-sheet-label",
  heading: "review-desk-decision-sheet-heading",
  reviewTitle: "review-desk-decision-sheet-review-title",
  question: "review-desk-decision-sheet-question",
  code: "review-desk-decision-sheet-code",
  close: "review-desk-decision-sheet-close",
  closeIcon: "review-desk-decision-sheet-close-icon"
} as const

const ROUND_STROKE = "round" as const

/**
 * The localized texts the caller supplies to the decision details sheet. The
 * package carries no translations.
 */
export const DecisionSheetLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  close: Schema.NonEmptyString,
  openItem: Schema.NonEmptyString,
  outcomes: ReviewOutcomeLabels
})
export type DecisionSheetLabels = typeof DecisionSheetLabels.Type

/**
 * The localized decision text of the sheet: the decision choice line and the
 * already formatted note lines. The package does not read the decision log or
 * a translation catalogue itself.
 */
export const DecisionSheetText = Schema.Struct({
  label: Schema.String,
  notes: Schema.Array(Schema.String)
})
export type DecisionSheetText = typeof DecisionSheetText.Type

export const DecisionSheetProps = Schema.Struct({
  open: Schema.Boolean,
  detail: DecisionDetail,
  text: DecisionSheetText,
  labels: DecisionSheetLabels,
  screenshotAlt: Schema.String,
  svg: Schema.optional(ArchivedThumbnailSvg)
})
export type DecisionSheetProps = typeof DecisionSheetProps.Type

/**
 * The sheet's close, settle and open-review intents. The parent owns `open`,
 * updates it from `RequestedClose` and `Settled`, and opens the review named
 * by `RequestedOpenReview`.
 */
export const DecisionSheetEvents = UiSchema.TaggedEnum({
  RequestedClose: { reason: DialogDismissReason },
  Settled: { open: Schema.Boolean },
  RequestedOpenReview: {
    reviewId: Schema.String,
    decisionId: Schema.String
  }
})
export type DecisionSheetEvents = typeof DecisionSheetEvents.Type

const DecisionSheetMessage = UiSchema.TaggedEnum({
  RequestedCloseSheet: { reason: DialogDismissReason },
  SettledSheet: { open: Schema.Boolean },
  PressedOpenItem: {}
})

const CloseIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(CLOSE_ICON_CLASS, CLASSES.closeIcon)
    .attrs({
      xmlns: SVG_NAMESPACE,
      width: String(24),
      height: String(24),
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linecap": ROUND_STROKE,
      "stroke-linejoin": ROUND_STROKE,
      "aria-hidden": "true",
      "data-icon": "inline-end"
    })
    .children(
      h.path.attr("d", "M18 6 6 18"),
      h.path.attr("d", "m6 6 12 12")
    )

/**
 * The details sheet of one archived decision: the title with the decision id,
 * the corner close button, the outcome and decision labels, the decision note
 * lines, the review title and question, the archived picture preview and the
 * footer action that asks to open the review. The parent owns whether the
 * sheet is open and handles its requests; the dialog focus, Escape and outside
 * press stay in the shared sheet and kit dialog.
 */
export const DecisionSheet = Html.component({
  name: "DecisionSheet",
  props: DecisionSheetProps,
  model: Schema.Null,
  message: DecisionSheetMessage,
  events: DecisionSheetEvents
}).make({
  init: () => null,
  update: {
    RequestedCloseSheet: ($, { reason }) =>
      $.emit(DecisionSheetEvents.RequestedClose({ reason })),
    SettledSheet: ($, { open }) =>
      $.emit(DecisionSheetEvents.Settled({ open })),
    PressedOpenItem: ($) =>
      $.emit(
        DecisionSheetEvents.RequestedOpenReview({
          reviewId: $.props.detail.decision.reviewId,
          decisionId: $.props.detail.decision.id
        })
      )
  },
  view: (h) => {
    const { open, detail, text, labels, screenshotAlt, svg } = h.props
    const { decision } = detail
    const shot = decisionThumbnail(detail.round)
    const thumbnail = shot === undefined
      ? undefined
      : ArchivedThumbnail(h, {
          shot,
          alt: screenshotAlt,
          ...(svg === undefined ? {} : { svg })
        })

    return Sheet(h, {
      props: { open, side: "right" },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: ({ reason }) =>
          DecisionSheetMessage.RequestedCloseSheet({ reason }),
        Settled: ({ open: settledOpen }) =>
          DecisionSheetMessage.SettledSheet({ open: settledOpen })
      },
      view: (sheet) =>
        h.div.class(HOST_CLASS).children(
          sheet.portal(h.div)?.children(
            sheet.backdrop(h.div),
            sheet
              .popup(h.div.class(CLASSES.root))
              .children(
                SheetHeader(h)
                  .class(CLASSES.header)
                  .children(
                    sheet.title(h.h2).children(labels.title),
                    sheet.description(h.p).children(
                      h.code.class(CLASSES.code).children(decision.id)
                    )
                  ),
                Button(h, {
                  element: sheet
                    .close(
                      h.button.class(
                        "review-desk-sheet-close",
                        CLASSES.close
                      )
                    )
                    .attr("aria-label", labels.close),
                  variant: "outline"
                })
                  .attr("data-variant", CLOSE_VARIANT)
                  .attr("data-size", CLOSE_SIZE)
                  .children(CloseIcon(h)),
                ScrollArea(h, {
                  class: CLASSES.scroll,
                  children: [h
                    .div
                    .class(CLASSES.details)
                    .children(
                      h.div.class(CLASSES.meta).children(
                        Badge(h, "secondary").children(
                          outcomeLabel(decision.outcome, labels.outcomes)
                        ),
                        h.span.class(CLASSES.label).children(text.label)
                      ),
                      DecisionNotes(h, text.notes),
                      h.div.class(CLASSES.heading).children(
                        h.h2
                          .class(CLASSES.reviewTitle)
                          .children(decision.reviewTitle),
                        h.p
                          .class(CLASSES.question)
                          .children(detail.round.question)
                      ),
                      thumbnail
                    )]
                }),
                SheetFooter(h).children(
                  Button(h, {
                    onPress: DecisionSheetMessage.PressedOpenItem()
                  })
                    .attr("data-slot", "button")
                    .children(labels.openItem)
                )
              )
          )
        )
    })
  }
})
