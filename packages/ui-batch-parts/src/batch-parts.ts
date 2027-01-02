import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import {
  batchProgress,
  batchWidths,
  type BatchReview
} from "@easter-review-desk/review-state/lib/batch-view"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@easter-review-desk/ui-card/card"
import {
  Empty,
  EmptyHeader,
  EmptyTitle
} from "@easter-review-desk/ui-empty/empty"
import { PixelWidth } from "@easter-review-desk/ui-pixel-width/pixel-width"
import { Progress } from "@easter-review-desk/ui-progress/progress"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"

const CLASSES = {
  toolbar: "review-desk-batch-parts-toolbar",
  list: "review-desk-batch-parts-list",
  listWide: "review-desk-batch-parts-list-wide",
  listNarrow: "review-desk-batch-parts-list-narrow",
  listScroll: "review-desk-batch-parts-list-scroll",
  frame: "review-desk-batch-parts-frame",
  frameSelectable: "review-desk-batch-parts-frame-selectable",
  frameSelected: "review-desk-batch-parts-frame-selected",
  frameTitle: "review-desk-batch-parts-frame-title",
  frameImage: "review-desk-batch-parts-frame-image",
  frameFooter: "review-desk-batch-parts-frame-footer",
  frameSelect: "review-desk-batch-parts-frame-select"
} as const

const ALL_WIDTH = "all"
const VERDICT_BADGE_VARIANT = "secondary"

/**
 * The selected image width of a batch: every width, or one pixel width.
 */
export const BatchWidth = Schema.Union([
  Schema.Literal(ALL_WIDTH),
  Schema.Number
])
export type BatchWidth = typeof BatchWidth.Type

/**
 * The localized labels of the verdict badges. The package carries no
 * translations.
 */
export const VerdictLabels = Schema.Struct({
  ok: Schema.NonEmptyString,
  needsChange: Schema.NonEmptyString
})
export type VerdictLabels = typeof VerdictLabels.Type

/** Preserve the separate count and prose fragments of the localized batch labels. */
export const BatchCountLabel = <Msg>(h: Html.H<Msg>, label: string) =>
  label.split(/(\p{Decimal_Number}+)/u).filter(part => part.length > 0).map(part => h.span.children(part))

/**
 * The options of the batch progress bar. The caller supplies the review and
 * the already localized label content, which may carry its own messages to
 * the parent.
 */
export interface BatchProgressOptions<Msg> {
  readonly key?: string | undefined
  readonly review: BatchReview
  readonly label: View.Input<Msg>
}

/**
 * The progress bar of a batch review: reviewed images against all images of
 * the batch, with the caller's localized label. The bar reports only the
 * share of images that already have a verdict.
 */
export const BatchProgress = <Msg>(
  h: Html.H<Msg>,
  options: BatchProgressOptions<Msg>
) => {
  const { total, open } = batchProgress(options.review)
  const value = total ? ((total - open) / total) * 100 : 0
  return Progress(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props: { value },
    label: options.label
  })
}

/**
 * The localized texts the caller supplies to the batch toolbar: the group's
 * accessible name and the label of the all-widths item.
 */
export const BatchToolbarLabels = Schema.Struct({
  width: Schema.NonEmptyString,
  all: Schema.NonEmptyString
})
export type BatchToolbarLabels = typeof BatchToolbarLabels.Type

/**
 * The intents of the batch toolbar: the reviewer asked for another image
 * width or for all widths. The parent stores the width; the toolbar starts no
 * request and changes nothing itself.
 */
export const BatchToolbarEvents = UiSchema.TaggedEnum({
  RequestedWidth: { width: BatchWidth }
})
export type BatchToolbarEvents = typeof BatchToolbarEvents.Type

const BatchToolbarItem = Schema.Struct({
  value: Schema.NonEmptyString,
  label: Schema.String
})
type BatchToolbarItem = typeof BatchToolbarItem.Type

const BatchToolbarMessage = UiSchema.TaggedEnum({
  Toggled: { value: Schema.Array(Schema.String) }
})

const BatchToolbarShellProps = Schema.Struct({
  review: Batch,
  items: Schema.Array(BatchToolbarItem),
  value: Schema.String,
  disabled: Schema.Boolean,
  labels: BatchToolbarLabels,
  progressLabel: Schema.String
})
type BatchToolbarShellProps = typeof BatchToolbarShellProps.Type

const BatchToolbarShell = Html.component({
  name: "BatchToolbar",
  props: BatchToolbarShellProps,
  model: Schema.Null,
  message: BatchToolbarMessage,
  events: BatchToolbarEvents
}).make({
  init: () => null,
  update: {
    Toggled: ($, { value }) => {
      if ($.props.disabled || value.length === 0) return $.model
      const first = value[0]
      if (first === undefined) return $.model
      const width: BatchWidth = first === ALL_WIDTH ? ALL_WIDTH : Number(first)
      return $.emit(BatchToolbarEvents.RequestedWidth({ width }))
    }
  },
  view: (h) => {
    const props = h.props
    return h.div.class(CLASSES.toolbar).children(
      ToggleGroup(h, {
        props: {
          value: [props.value],
          items: props.items.map((item) => ({
            value: item.value,
            disabled: props.disabled
          })),
          disabled: props.disabled
        },
        onEmit: {
          Toggled: ({ value }) => BatchToolbarMessage.Toggled({ value })
        },
        view: (group) =>
          group.root(h.div.attr("aria-label", props.labels.width)).children(
            props.items.map((item) =>
              group
                .item({ element: h.button.attr("aria-label", item.label), value: item.value })
                .children(
                  item.value === ALL_WIDTH
                    ? item.label
                    : PixelWidth(h, item.label)
                )
            )
          )
      }),
      BatchProgress(h, {
        review: props.review,
        label: BatchCountLabel(h, props.progressLabel)
      })
    )
  }
})

/**
 * The options of the batch toolbar: the displayed review, the controlled
 * width, whether width changes are disabled, the localized labels, the
 * localized progress label and the formatter of one pixel width label,
 * such as `390 px`. `onEmit` receives the typed width requests; the parent
 * stores the width.
 */
export interface BatchToolbarOptions<Msg> {
  readonly key?: string | undefined
  readonly review: BatchReview
  readonly width: BatchWidth
  readonly disabled: boolean
  readonly labels: BatchToolbarLabels
  readonly progressLabel: string
  readonly formatWidth: (width: number) => string
  readonly onEmit?:
    | View.Child.Options<
      BatchToolbarShellProps,
      BatchToolbarEvents,
      NoInfer<Msg>
    >["onEmit"]
    | undefined
}

/**
 * The width toggle group and progress bar of a batch review. The group lists
 * all widths first and then every distinct image width of the batch in
 * ascending order. The caller owns the selected width and receives each
 * width request as `BatchToolbarEvents.RequestedWidth`. While `disabled`, the
 * group ignores presses and reports nothing.
 */
export const BatchToolbar = <Msg>(
  h: Html.H<Msg>,
  options: BatchToolbarOptions<Msg>
) => {
  const items: ReadonlyArray<BatchToolbarItem> = [
    { value: ALL_WIDTH, label: options.labels.all },
    ...batchWidths(options.review).map((width) => ({
      value: String(width),
      label: options.formatWidth(width)
    }))
  ]
  const props: BatchToolbarShellProps = {
    review: options.review,
    items,
    value: String(options.width),
    disabled: options.disabled,
    labels: options.labels,
    progressLabel: options.progressLabel
  }
  return BatchToolbarShell(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
  })
}

/**
 * The options of the verdict badge: the frame and the localized verdict
 * labels.
 */
export interface VerdictOptions {
  readonly frame: Frame
  readonly labels: VerdictLabels
}

/**
 * The verdict badge of a frame. A frame without a verdict renders nothing;
 * an ok frame shows a secondary `ok` badge and a change frame a secondary
 * `needsChange` badge.
 */
export const Verdict = <Msg>(
  h: Html.H<Msg>,
  options: VerdictOptions
) => {
  const verdict = options.frame.verdict
  if (verdict === undefined) return undefined
  return Badge(h, VERDICT_BADGE_VARIANT).children(
    verdict === "ok" ? options.labels.ok : options.labels.needsChange
  )
}

/**
 * The localized texts the caller supplies to the frame grid: the empty state
 * text, the active badge, the select button text and the verdict labels.
 */
export const FrameGridLabels = Schema.Struct({
  empty: Schema.NonEmptyString,
  active: Schema.NonEmptyString,
  select: Schema.NonEmptyString,
  verdict: VerdictLabels
})
export type FrameGridLabels = typeof FrameGridLabels.Type

/**
 * The intents of the frame grid: a frame was selected, by pressing its card
 * or its select button. The parent stores the selected frame id.
 */
export const FrameGridEvents = UiSchema.TaggedEnum({
  SelectedFrame: { frameId: Schema.String }
})
export type FrameGridEvents = typeof FrameGridEvents.Type

const FrameGridEntry = Schema.Struct({
  frame: Frame,
  widthLabel: Schema.String,
  frameLabel: Schema.String,
  selectLabel: Schema.String
})
type FrameGridEntry = typeof FrameGridEntry.Type

const FrameGridMessage = UiSchema.TaggedEnum({
  SelectedFrame: { frameId: Schema.String }
})

const FrameGridShellProps = Schema.Struct({
  entries: Schema.Array(FrameGridEntry),
  selectedId: Schema.optional(Schema.String),
  wide: Schema.Boolean,
  selectionDisabled: Schema.Boolean,
  labels: FrameGridLabels
})
type FrameGridShellProps = typeof FrameGridShellProps.Type

const FrameGridShell = Html.component({
  name: "FrameGrid",
  props: FrameGridShellProps,
  model: Schema.Null,
  message: FrameGridMessage,
  events: FrameGridEvents
}).make({
  init: () => null,
  update: {
    SelectedFrame: ($, { frameId }) =>
      $.emit(FrameGridEvents.SelectedFrame({ frameId }))
  },
  view: (h) => {
    const props = h.props
    if (props.entries.length === 0) {
      return Empty(h).children(
        EmptyHeader(h).children(
          EmptyTitle(h).children(props.labels.empty)
        )
      )
    }
    return h.div
      .class(
        CLASSES.list,
        props.wide ? CLASSES.listWide : CLASSES.listNarrow
      )
      .attr("data-batch-list", "true")
      .children(
        ScrollArea(h, {
          class: CLASSES.listScroll,
          children: props.entries.map((entry) => {
            const selected = props.selectedId === entry.frame.id
            return Card(h, "sm")
              .key(entry.frame.id)
              .class(
                CLASSES.frame,
                props.selectionDisabled ? undefined : CLASSES.frameSelectable,
                selected ? CLASSES.frameSelected : undefined
              )
              .on(
                "click",
                FrameGridMessage.SelectedFrame({ frameId: entry.frame.id })
              )
              .children(
                CardHeader(h).children(
                  CardTitle(h)
                    .class(CLASSES.frameTitle)
                    .children(entry.frame.page),
                  CardDescription(h).children(
                    PixelWidth(h, entry.widthLabel)
                  ),
                  selected
                    ? CardAction(h).children(
                        Badge(h).children(props.labels.active)
                      )
                    : undefined
                ),
                CardContent(h).children(
                  h.img
                    .class(CLASSES.frameImage)
                    .attr("src", entry.frame.shot.src)
                    .attr("alt", entry.frameLabel)
                ),
                CardFooter(h)
                  .class(CLASSES.frameFooter)
                  .children(
                    Verdict(h, {
                      frame: entry.frame,
                      labels: props.labels.verdict
                    }),
                    Button(h, {
                      variant: selected ? "default" : "outline",
                      props: {
                        disabled: props.selectionDisabled && !selected,
                        focusableWhenDisabled: true
                      },
                      onPress: FrameGridMessage.SelectedFrame({
                        frameId: entry.frame.id
                      })
                    })
                      .attr("data-slot", "button")
                      .class(CLASSES.frameSelect)
                      .attr("aria-current", selected ? "true" : undefined)
                      .attr("aria-label", entry.selectLabel)
                      .children(props.labels.select)
                  )
              )
          })
        })
      )
  }
})

/**
 * The options of the frame grid: the frames in display order, the optional
 * controlled selected frame id, whether the grid uses the wide layout, whether
 * selection is disabled, the localized labels, the pixel width formatter,
 * the frame label formatter used as the image alt text, the select button
 * label formatter and the optional typed event handler. `onEmit` receives
 * `FrameGridEvents.SelectedFrame` with the frame id; the parent stores it.
 */
export interface FrameGridOptions<Msg> {
  readonly key?: string | undefined
  readonly frames: ReadonlyArray<Frame>
  readonly selectedId?: string | undefined
  readonly wide: boolean
  readonly selectionDisabled: boolean
  readonly labels: FrameGridLabels
  readonly formatWidth: (width: number) => string
  readonly formatFrameLabel: (page: string, width: number) => string
  readonly formatSelectLabel: (page: string, width: number) => string
  readonly onEmit?:
    | View.Child.Options<
      FrameGridShellProps,
      FrameGridEvents,
      NoInfer<Msg>
    >["onEmit"]
    | undefined
}

/**
 * The grid of frames of a batch review. An empty list renders the shared
 * empty state with the localized empty text. Each frame is a small card with
 * its page title, pixel width, picture, verdict badge and select button; the
 * selected card shows the active badge and an outline. The list keeps the
 * original scroll area, with the wide layout filling its height and the narrow
 * layout letting the viewport overflow. Selecting a card or its select button
 * emits `FrameGridEvents.SelectedFrame`; the parent owns the selection.
 */
export const FrameGrid = <Msg>(
  h: Html.H<Msg>,
  options: FrameGridOptions<Msg>
) => {
  const entries: ReadonlyArray<FrameGridEntry> = options.frames.map(
    (frame) => ({
      frame,
      widthLabel: options.formatWidth(frame.shot.width),
      frameLabel: options.formatFrameLabel(frame.page, frame.shot.width),
      selectLabel: options.formatSelectLabel(frame.page, frame.shot.width)
    })
  )
  const props: FrameGridShellProps = {
    entries,
    ...(options.selectedId === undefined
      ? {}
      : { selectedId: options.selectedId }),
    wide: options.wide,
    selectionDisabled: options.selectionDisabled,
    labels: options.labels
  }
  return FrameGridShell(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
  })
}
