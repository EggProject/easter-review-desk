import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import {
  BatchCountLabel,
  BatchProgress
} from "@easter-review-desk/ui-batch-parts/batch-parts"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  DecidedFrames,
  DecidedFramesLabels
} from "@easter-review-desk/ui-decided-frames/decided-frames"
import {
  batchProgress,
  type BatchReview
} from "@easter-review-desk/review-state/lib/batch-view"

const CLASSES = {
  root: "review-desk-batch-result",
  restOk: "review-desk-batch-result-rest",
  remaining: "review-desk-batch-result-remaining",
  finish: "review-desk-batch-result-finish"
} as const

/**
 * The fixed localized texts the caller supplies to the batch result summary.
 * The decided frames labels cover the reviewed list, including its verdict
 * badge texts. The package carries no translations.
 */
export const BatchResultLabels = Schema.Struct({
  restOk: Schema.NonEmptyString,
  finish: Schema.NonEmptyString,
  decided: DecidedFramesLabels
})
export type BatchResultLabels = typeof BatchResultLabels.Type

/**
 * The intents of the batch result summary: approving every remaining frame,
 * finishing the review, or returning to a decided frame. The parent performs
 * the writes and stores the selection.
 */
export const BatchResultEvents = UiSchema.TaggedEnum({
  RequestedAcceptRemaining: {},
  RequestedFinish: {},
  SelectedFrame: { frame: Frame }
})
export type BatchResultEvents = typeof BatchResultEvents.Type

type BatchResultOnEmit<Msg> = View.Child.Options<
  unknown,
  BatchResultEvents,
  Msg
>["onEmit"]

const emitBatchResult = <Msg>(
  onEmit: BatchResultOnEmit<Msg>,
  event: BatchResultEvents
): Msg | undefined => {
  if (onEmit === undefined) return undefined
  if (typeof onEmit === "function") return onEmit(event)
  switch (event._tag) {
    case "RequestedAcceptRemaining":
      return onEmit.RequestedAcceptRemaining(event)
    case "RequestedFinish":
      return onEmit.RequestedFinish(event)
    case "SelectedFrame":
      return onEmit.SelectedFrame(event)
  }
}

/**
 * The options of the batch result summary: the displayed review, the already
 * localized progress label, the formatter of the remaining-image sentence,
 * the selection and lock flags, the localized labels, the decided frame
 * formatters and the optional typed event handler.
 */
export interface BatchResultOptions<Msg> {
  readonly key?: string | undefined
  readonly review: BatchReview
  readonly selectedId?: string | undefined
  readonly selectionDisabled: boolean
  readonly blocked?: boolean | undefined
  readonly busy?: boolean | undefined
  readonly progressLabel: string
  readonly labels: BatchResultLabels
  readonly formatRemaining: (open: number) => string
  readonly formatReviewed: (count: number) => string
  readonly formatWidth: (width: number) => string
  readonly formatFrameLabel: (page: string, width: number) => string
  readonly formatZoomLabel: (label: string) => string
  readonly formatReturnLabel: (page: string, width: number) => string
  readonly onEmit?: BatchResultOnEmit<NoInfer<Msg>> | undefined
}

/**
 * The summary of the decisions of a batch review: the progress bar, the
 * outline button approving every remaining image, the remaining-image
 * sentence, the finish-review button and the decided frames list. The parent
 * receives the two action requests and the decided frame selection as typed
 * events, and owns the network writes, the notification and the selection.
 * `blocked` locks both actions while leaving the frame selection as the
 * caller sets it; `busy` locks both actions and disables the decided frame
 * selection, like a pending close or bulk approval.
 */
export const BatchResult = <Msg>(
  h: Html.H<Msg>,
  options: BatchResultOptions<Msg>
) => {
  const open = batchProgress(options.review).open
  const busy = options.busy === true
  const locked = options.blocked === true || busy
  const acceptDisabled = open === 0 || locked
  const finishDisabled = open > 0 || locked
  const root = h.div.class(CLASSES.root).children(
    BatchProgress(h, {
      review: options.review,
      label: BatchCountLabel(h, options.progressLabel)
    }),
    Button(h, {
      variant: "outline",
      props: {
        disabled: acceptDisabled,
        focusableWhenDisabled: true
      },
      onPress: acceptDisabled
        ? undefined
        : emitBatchResult(
            options.onEmit,
            BatchResultEvents.RequestedAcceptRemaining()
          )
    })
      .attr("data-slot", "button")
      .class(CLASSES.restOk)
      .children(options.labels.restOk),
    h.p
      .class(CLASSES.remaining)
      .children(BatchCountLabel(h, options.formatRemaining(open))),
    Button(h, {
      props: { disabled: finishDisabled },
      onPress: finishDisabled
        ? undefined
        : emitBatchResult(
            options.onEmit,
            BatchResultEvents.RequestedFinish()
          )
    })
      .attr("data-slot", "button")
      .class(CLASSES.finish)
      .children(options.labels.finish),
    DecidedFrames(h, {
      review: options.review,
      ...(options.selectedId === undefined
        ? {}
        : { selectedId: options.selectedId }),
      selectionDisabled: options.selectionDisabled || busy,
      labels: options.labels.decided,
      formatReviewed: options.formatReviewed,
      formatWidth: options.formatWidth,
      formatFrameLabel: options.formatFrameLabel,
      formatZoomLabel: options.formatZoomLabel,
      formatReturnLabel: options.formatReturnLabel,
      onEmit: {
        SelectedFrame: ({ frame }) =>
          emitBatchResult(
            options.onEmit,
            BatchResultEvents.SelectedFrame({ frame })
          )
      }
    })
  )
  return options.key === undefined ? root : root.key(options.key)
}
