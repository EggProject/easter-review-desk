import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog } from "effect/ui/kit"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import {
  decidedFrames,
  type BatchReview
} from "@easter-review-desk/review-state/lib/batch-view"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Empty,
  EmptyDescription
} from "@easter-review-desk/ui-empty/empty"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from "@easter-review-desk/ui-item/item"
import { PixelWidth } from "@easter-review-desk/ui-pixel-width/pixel-width"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import {
  Verdict,
  VerdictLabels
} from "@easter-review-desk/ui-batch-parts/batch-parts"

const MAX_WIDTH_PREFIX = "max-width: "
const PIXEL_UNIT = "px"

const CLASSES = {
  section: "review-desk-decided-frames-section",
  heading: "review-desk-decided-frames-heading",
  empty: "review-desk-decided-frames-empty",
  list: "review-desk-decided-frames-list",
  item: "review-desk-decided-frames-item",
  content: "review-desk-decided-frames-content",
  note: "review-desk-decided-frames-note",
  returnButton: "review-desk-decided-frames-return",
  dialog: "review-desk-decided-frames-dialog",
  dialogPortal: "review-desk-decided-frames-dialog-portal",
  dialogOverlay: "review-desk-decided-frames-dialog-overlay",
  dialogContent: "review-desk-decided-frames-dialog-content",
  dialogScroll: "review-desk-decided-frames-dialog-scroll",
  dialogBody: "review-desk-decided-frames-dialog-body",
  dialogHeader: "review-desk-decided-frames-dialog-header",
  dialogTitle: "review-desk-decided-frames-dialog-title",
  dialogImage: "review-desk-decided-frames-dialog-image",
  thumbnail: "review-desk-decided-frames-thumbnail",
  thumbnailImage: "review-desk-decided-frames-thumbnail-image"
} as const

const HEADING_IDENTIFIER = "heading"
const ZOOM_DIALOG_KEY_PREFIX = "decided-frame-zoom-"

/**
 * The localized texts the caller supplies to the decided frames list:
 * the return-to-editor button text, the close button text of the zoom
 * dialog, the empty state description and the verdict badge labels.
 */
export const DecidedFramesLabels = Schema.Struct({
  returnToEditor: Schema.NonEmptyString,
  close: Schema.NonEmptyString,
  noneReviewed: Schema.NonEmptyString,
  verdict: VerdictLabels
})
export type DecidedFramesLabels = typeof DecidedFramesLabels.Type

/**
 * The intents of the decided frames list: the reviewer asked to return to a
 * decided frame. The parent stores the selection and switches the width if
 * the frame is not in the visible list.
 */
export const DecidedFramesEvents = UiSchema.TaggedEnum({
  SelectedFrame: { frame: Frame }
})
export type DecidedFramesEvents = typeof DecidedFramesEvents.Type

const DecidedFrameEntry = Schema.Struct({
  frame: Frame,
  widthLabel: Schema.String,
  frameLabel: Schema.String,
  zoomLabel: Schema.String,
  returnLabel: Schema.String
})
type DecidedFrameEntry = typeof DecidedFrameEntry.Type

const DecidedFramesMessage = UiSchema.TaggedEnum({
  OpenedZoom: { frameId: Schema.String },
  ClosedZoom: { frameId: Schema.String },
  SelectedFrame: { frame: Frame }
})

const DecidedFramesModel = Schema.Struct({
  openFrameId: Schema.NullOr(Schema.String)
})

const DecidedFramesShellProps = Schema.Struct({
  heading: Schema.String,
  entries: Schema.Array(DecidedFrameEntry),
  selectedId: Schema.optional(Schema.String),
  selectionDisabled: Schema.Boolean,
  labels: DecidedFramesLabels
})
type DecidedFramesShellProps = typeof DecidedFramesShellProps.Type

const DecidedFramesShell = Html.component({
  name: "DecidedFrames",
  props: DecidedFramesShellProps,
  model: DecidedFramesModel,
  message: DecidedFramesMessage,
  events: DecidedFramesEvents
}).make({
  init: () => ({ openFrameId: null }),
  update: {
    OpenedZoom: ($, { frameId }) => $.evolve({ openFrameId: frameId }),
    ClosedZoom: ($, { frameId }) =>
      $.model.openFrameId === frameId
        ? $.evolve({ openFrameId: null })
        : $.model,
    SelectedFrame: ($, { frame }) =>
      $.emit(DecidedFramesEvents.SelectedFrame({ frame }))
  },
  view: (h, model) => {
    const props = h.props
    const headingId = h.id(HEADING_IDENTIFIER)
    return h.section
      .class(CLASSES.section)
      .attr("aria-labelledby", headingId)
      .children(
        h.h2
          .class(CLASSES.heading)
          .attr("id", headingId)
          .children(props.heading),
        props.entries.length === 0
          ? Empty(h)
              .class(CLASSES.empty)
              .children(
                EmptyDescription(h).children(props.labels.noneReviewed)
              )
          : ItemGroup(h)
              .class(CLASSES.list)
              .attr("aria-labelledby", headingId)
              .children(
                props.entries.map((entry) => {
                  const selected = props.selectedId === entry.frame.id
                  return Item(h, {
                    variant: selected ? "muted" : "outline",
                    size: "sm"
                  })
                    .key(entry.frame.id)
                    .class(CLASSES.item)
                    .children(
                      ItemMedia(h).children(
                        Dialog(h, {
                          key: ZOOM_DIALOG_KEY_PREFIX + entry.frame.id,
                          props: {
                            open: model.openFrameId === entry.frame.id
                          },
                          onEmit: {
                            RequestedOpen: () =>
                              DecidedFramesMessage.OpenedZoom({
                                frameId: entry.frame.id
                              }),
                            RequestedClose: () =>
                              DecidedFramesMessage.ClosedZoom({
                                frameId: entry.frame.id
                              }),
                            Settled: () => undefined
                          },
                          view: (dialog) =>
                            h.div
                              .class(CLASSES.dialog)
                              .attr("data-slot", "dialog")
                              .children(
                                dialog
                                  .trigger(h.button)
                                  .class(CLASSES.thumbnail)
                                  .attr("data-slot", "dialog-trigger")
                                  .attr("aria-label", entry.zoomLabel)
                                  .children(
                                    h.img
                                      .class(CLASSES.thumbnailImage)
                                      .attr("src", entry.frame.shot.src)
                                      .attr("alt", "")
                                  ),
                                dialog
                                  .portal(
                                    h.div
                                      .class(CLASSES.dialogPortal)
                                      .attr("data-slot", "dialog-portal")
                                  )
                                  ?.children(
                                    dialog.backdrop(
                                      h.div
                                        .class(CLASSES.dialogOverlay)
                                        .attr("data-slot", "dialog-overlay")
                                    ),
                                    dialog
                                      .popup(
                                        h.div
                                          .class(CLASSES.dialogContent)
                                          .attr(
                                            "data-slot",
                                            "dialog-content"
                                          )
                                      )
                                      .children(
                                        ScrollArea(h, {
                                          class: CLASSES.dialogScroll,
                                          children: [h.div
                                            .class(CLASSES.dialogBody)
                                            .children(
                                              h.div
                                                .class(
                                                  CLASSES.dialogHeader
                                                )
                                                .attr(
                                                  "data-slot",
                                                  "dialog-header"
                                                )
                                                .children(
                                                  dialog
                                                    .title(
                                                      h.h2
                                                        .class(
                                                          CLASSES.dialogTitle
                                                        )
                                                        .attr(
                                                          "data-slot",
                                                          "dialog-title"
                                                        )
                                                    )
                                                    .children(
                                                      entry.frameLabel
                                                    ),
                                                  Button(h, {
                                                    element: dialog.close(
                                                      h.button
                                                    ),
                                                    variant: "outline"
                                                  })
                                                    .attr(
                                                      "data-slot",
                                                      "dialog-close"
                                                    )
                                                    .children(
                                                      props.labels.close
                                                    )
                                                ),
                                              h.img
                                                .class(CLASSES.dialogImage)
                                                .attr(
                                                  "src",
                                                  entry.frame.shot.src
                                                )
                                                .attr(
                                                  "alt",
                                                  entry.frameLabel
                                                )
                                                .attr(
                                                  "style",
                                                  MAX_WIDTH_PREFIX +
                                                    String(
                                                      entry.frame.shot.width
                                                    ) +
                                                    PIXEL_UNIT
                                                )
                                            )]
                                        })
                                      )
                                  )
                              )
                        })
                      ),
                      ItemContent(h)
                        .class(CLASSES.content)
                        .children(
                          ItemTitle(h).children(
                            entry.frame.page + " · ",
                            ...PixelWidth(h, entry.widthLabel)
                          ),
                          Verdict(h, {
                            frame: entry.frame,
                            labels: props.labels.verdict
                          }),
                          entry.frame.note
                            ? h.p
                                .class(CLASSES.note)
                                .children(entry.frame.note)
                            : undefined
                        ),
                      ItemActions(h).children(
                        Button(h, {
                          variant: "outline",
                          props: {
                            disabled: props.selectionDisabled,
                            focusableWhenDisabled: true
                          },
                          onPress: DecidedFramesMessage.SelectedFrame({
                            frame: entry.frame
                          })
                        })
                          .attr("data-slot", "button")
                          .class(CLASSES.returnButton)
                          .attr(
                            "aria-current",
                            selected ? "true" : undefined
                          )
                          .attr("aria-label", entry.returnLabel)
                          .children(props.labels.returnToEditor)
                      )
                    )
                })
              )
      )
  }
})

/**
 * The options of the decided frames list: the displayed review, the optional
 * controlled selected frame id, whether returning to a frame is disabled, the
 * localized labels and the formatters of the counted heading, pixel width,
 * frame label, zoom button accessible name and return button accessible name.
 * `onEmit` receives the typed `DecidedFramesEvents.SelectedFrame` with the
 * frame.
 */
export interface DecidedFramesOptions<Msg> {
  readonly key?: string | undefined
  readonly review: BatchReview
  readonly selectedId?: string | undefined
  readonly selectionDisabled: boolean
  readonly labels: DecidedFramesLabels
  readonly formatReviewed: (count: number) => string
  readonly formatWidth: (width: number) => string
  readonly formatFrameLabel: (page: string, width: number) => string
  readonly formatZoomLabel: (label: string) => string
  readonly formatReturnLabel: (page: string, width: number) => string
  readonly onEmit?:
    | View.Child.Options<
      DecidedFramesShellProps,
      DecidedFramesEvents,
      NoInfer<Msg>
    >["onEmit"]
    | undefined
}

/**
 * The decided frames of a batch review: a headed section listing every frame
 * with a verdict, in review order. Each row shows a zoomable thumbnail, the
 * page and pixel width, the verdict badge and the optional note, and a
 * return button. A row whose frame is selected uses the muted item variant
 * and marks its return button as current. Clicking the thumbnail opens the
 * frame in a zoom dialog with its localized title, a close button and the
 * picture at its own width. The selected frame id is controlled; the parent
 * receives the selection as `DecidedFramesEvents.SelectedFrame`. While
 * `selectionDisabled`, every return button ignores presses while thumbnails
 * still zoom. Without decided frames the section shows the shared empty
 * description; the zoom state stays local to the list.
 */
export const DecidedFrames = <Msg>(
  h: Html.H<Msg>,
  options: DecidedFramesOptions<Msg>
) => {
  const decided = decidedFrames(options.review)
  const entries: ReadonlyArray<DecidedFrameEntry> = decided.map((frame) => {
    const frameLabel = options.formatFrameLabel(
      frame.page,
      frame.shot.width
    )
    return {
      frame,
      widthLabel: options.formatWidth(frame.shot.width),
      frameLabel,
      zoomLabel: options.formatZoomLabel(frameLabel),
      returnLabel: options.formatReturnLabel(frame.page, frame.shot.width)
    }
  })
  const props: DecidedFramesShellProps = {
    heading: options.formatReviewed(decided.length),
    entries,
    ...(options.selectedId === undefined
      ? {}
      : { selectedId: options.selectedId }),
    selectionDisabled: options.selectionDisabled,
    labels: options.labels
  }
  return DecidedFramesShell(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
  })
}
