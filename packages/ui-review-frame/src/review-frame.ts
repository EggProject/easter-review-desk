import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import { Resizable } from "@easter-review-desk/ui-resizable/resizable"
import { ReviewDraftProvider } from "@easter-review-desk/ui-review-draft/review-draft"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import { MaximizedBar, ReviewHeader } from "./header.ts"
import { navigationKeyIntent } from "./navigation.ts"
import { waitingNeighbours } from "./status.ts"
import type { ReviewQueueEntry } from "./status.ts"

export { ReviewQueueEntry } from "./status.ts"

// The frame hears the screen keys on the window in the bubble phase, after
// the document listeners of the content inside the frame. An inner list or
// tooltip that cancels Escape therefore keeps the frame from acting on it.
declare module "effect/ui/html/HtmlSubscription" {
  interface WindowEvents {
    readonly keydown: Html.KeyPayload
  }
}

const CLASSES = {
  upperScroll: "review-desk-review-frame-upper-scroll",
  heightFull: "review-desk-review-frame-height-full",
  overflowVisible: "review-desk-review-frame-overflow-visible",
  marks: "review-desk-review-frame-marks",
  marksNarrow: "review-desk-review-frame-marks-narrow",
  lowerScroll: "review-desk-review-frame-lower-scroll",
  lowerNarrow: "review-desk-review-frame-lower-narrow",
  side: "review-desk-review-frame-side",
  sideNarrow: "review-desk-review-frame-side-narrow",
  sideMaximized: "review-desk-review-frame-side-maximized",
  viewerScroll: "review-desk-review-frame-viewer-scroll",
  fill: "review-desk-review-frame-fill",
  ownScroll: "review-desk-review-frame-own-scroll",
  viewer: "review-desk-review-frame-viewer",
  viewerWide: "review-desk-review-frame-viewer-wide",
  viewerMaximized: "review-desk-review-frame-viewer-maximized",
  columns: "review-desk-review-frame-columns",
  columnsNarrow: "review-desk-review-frame-columns-narrow",
  root: "review-desk-review-frame",
  wide: "review-desk-review-frame-wide",
  layout: "review-desk-review-frame-layout"
} as const

const TITLE_ELEMENT_NAME = "ReviewFrameTitle"
const MAXIMIZE_ELEMENT_NAME = "ReviewFrameMaximize"
const EXIT_ELEMENT_NAME = "ReviewFrameExit"

const labelFields = {
  back: Schema.NonEmptyString,
  kind: Schema.NonEmptyString,
  status: Schema.NonEmptyString,
  full: Schema.NonEmptyString,
  fullHint: Schema.NonEmptyString,
  exit: Schema.NonEmptyString,
  escape: Schema.NonEmptyString,
  queue: Schema.NonEmptyString,
  previous: Schema.NonEmptyString,
  next: Schema.NonEmptyString,
  resize: Schema.NonEmptyString,
  resizeMarks: Schema.NonEmptyString
}

/**
 * The localized texts the caller supplies to the review frame. The package
 * carries no translations. `kind` and `status` are the already translated
 * kind and status of the displayed review.
 */
export const ReviewFrameLabels = Schema.Struct(labelFields)
export type ReviewFrameLabels = typeof ReviewFrameLabels.Type

const ReviewFrameTextLabels = Schema.Struct({
  ...labelFields,
  position: Schema.String,
  waiting: Schema.String
})
type ReviewFrameTextLabels = typeof ReviewFrameTextLabels.Type

/**
 * The panel shares and minimums of the frame. The values are the caller's
 * configuration: the viewer share and its percentage minimum, the side
 * panel's pixel minimum, and the upper side-panel share and shared percentage
 * minimum of the marks panel and its lower panel.
 */
export const ReviewFrameLayout = Schema.Struct({
  viewerPct: Schema.Number,
  viewerMinPct: Schema.Number,
  sideMinPx: Schema.Number,
  upperPct: Schema.Number,
  upperMinPct: Schema.Number
})
export type ReviewFrameLayout = typeof ReviewFrameLayout.Type

/**
 * Optional pixel offsets of the full-screen tooltip from the caller's
 * configuration.
 */
export const ReviewFramePopup = Schema.Struct({
  sideOffset: Schema.optional(Schema.Number),
  alignOffset: Schema.optional(Schema.Number)
})
export type ReviewFramePopup = typeof ReviewFramePopup.Type

/**
 * The screen operations the frame asks its parent to perform: open another
 * review of the waiting queue, or go back. The frame navigates nowhere
 * itself.
 */
export const ReviewFrameEvents = UiSchema.TaggedEnum({
  RequestedOpenReview: { reviewId: Schema.String },
  RequestedBack: {}
})
export type ReviewFrameEvents = typeof ReviewFrameEvents.Type

/**
 * The shared state of a mounted `ReviewFrame`: whether the viewer covers the
 * window in full screen.
 */
export const ReviewFrameState = Schema.Struct({
  maximized: Schema.Boolean
})
export type ReviewFrameState = typeof ReviewFrameState.Type

/**
 * The messages a reader of `ReviewFrameStateProvider` can send with `$.send`.
 */
export const ReviewFrameStateMessage = UiSchema.TaggedEnum({
  ChangedMaximized: { maximized: Schema.Boolean }
})
export type ReviewFrameStateMessage = typeof ReviewFrameStateMessage.Type

/**
 * The provider of the frame's full-screen state. `ReviewFrame` mounts it
 * around the shell and every slot, so content in a slot reads the current
 * value with `useMaximized` from a component whose definition declares
 * `reads: { reviewFrame: ReviewFrameStateProvider }`.
 */
export const ReviewFrameStateProvider = Html.component({
  name: "ReviewFrameStateProvider",
  props: Schema.Struct({}),
  model: ReviewFrameState,
  message: ReviewFrameStateMessage,
  shares: {
    value: ({ model }): ReviewFrameState => ({
      maximized: model.maximized
    }),
    schema: ReviewFrameState,
    receives: ["ChangedMaximized"]
  },
  restore: false
}).make({
  init: () => ({ maximized: false }),
  update: {
    ChangedMaximized: ($, { maximized }) =>
      $.model.maximized === maximized
        ? $.model
        : $.evolve({ maximized })
  }
})

/**
 * Reads whether the frame's viewer is in full screen inside a component view
 * whose definition declares `reads: { reviewFrame: ReviewFrameStateProvider }`.
 */
export const useMaximized = (
  h: { readonly reads: { readonly reviewFrame: ReviewFrameState } }
): boolean => h.reads.reviewFrame.maximized

const ReviewFrameShellProps = Schema.Struct({
  title: Schema.String,
  issueKey: Schema.String,
  sessionId: Schema.String,
  labels: ReviewFrameTextLabels,
  inQueue: Schema.Boolean,
  previousId: Schema.optional(Schema.String),
  nextId: Schema.optional(Schema.String),
  wide: Schema.Boolean,
  ownScroll: Schema.Boolean,
  hasLowerPanel: Schema.Boolean,
  focusReady: Schema.Boolean,
  layout: ReviewFrameLayout,
  popup: Schema.optional(ReviewFramePopup)
})
type ReviewFrameShellProps = typeof ReviewFrameShellProps.Type

const ReviewFrameMessage = UiSchema.TaggedEnum({
  PressedBack: {},
  PressedEscape: {},
  ChangedHint: { open: Schema.Boolean },
  DismissedHint: {},
  OpenedReview: { reviewId: Schema.String },
  PressedMaximize: {},
  PressedExit: {},
  BecameReady: {}
})

const ReviewFrameModel = Schema.Struct({ hintOpen: Schema.Boolean })

const VIEWER_KEY = "viewer"
const PANEL_KEY = "panel"
const LOWER_KEY = "lower"
const TitleElement = Html.ref(TITLE_ELEMENT_NAME, "h1")
const MaximizeButton = Html.ref(MAXIMIZE_ELEMENT_NAME, "button")
const ExitButton = Html.ref(EXIT_ELEMENT_NAME, "button")

const focusTitle = HtmlCommand.Focus.make({ ref: TitleElement }).pipe(
  EffectCommand.asNoop
)
const focusMaximizeButton = HtmlCommand.Focus.make({
  ref: MaximizeButton
}).pipe(EffectCommand.asNoop)
const focusExitButton = HtmlCommand.Focus.make({ ref: ExitButton }).pipe(
  EffectCommand.asNoop
)

const ReviewFrameShell = Html.component({
  name: "ReviewFrame",
  props: ReviewFrameShellProps,
  model: ReviewFrameModel,
  message: ReviewFrameMessage,
  events: ReviewFrameEvents,
  reads: { reviewFrame: ReviewFrameStateProvider, reviewDraft: ReviewDraftProvider },
  slots: ["content", "panel", "lowerPanel"],
  restore: false
}).make({
  init: ($) => {
    const initial = { hintOpen: false }
    return $.props.focusReady ? $.set(initial).run(focusTitle) : initial
  },
  onPropsChange: (props, previous) => {
    if (!previous.focusReady && props.focusReady) {
      return ReviewFrameMessage.BecameReady()
    }
    return undefined
  },
  update: {
    PressedBack: ($) => $.emit(ReviewFrameEvents.RequestedBack()),
    ChangedHint: ($, { open }) => $.evolve({ hintOpen: open }),
    DismissedHint: ($) => $.reads.reviewDraft.optionFocused
      ? $.emit(ReviewFrameEvents.RequestedBack())
      : $.model,
    PressedEscape: ($) =>
      $.reads.reviewFrame.maximized
        ? $.send(
            ReviewFrameStateProvider,
            ReviewFrameStateMessage.ChangedMaximized({ maximized: false })
          ).run(focusMaximizeButton)
        : $.emit(ReviewFrameEvents.RequestedBack()),
    OpenedReview: ($, { reviewId }) =>
      $.emit(ReviewFrameEvents.RequestedOpenReview({ reviewId })),
    PressedMaximize: ($) =>
      $.reads.reviewFrame.maximized
        ? $.model
        : $.send(
            ReviewFrameStateProvider,
            ReviewFrameStateMessage.ChangedMaximized({ maximized: true })
          ).run(focusExitButton),
    PressedExit: ($) =>
      $.reads.reviewFrame.maximized
        ? $.send(
            ReviewFrameStateProvider,
            ReviewFrameStateMessage.ChangedMaximized({ maximized: false })
          ).run(focusMaximizeButton)
        : $.model,
    BecameReady: ($) =>
      $.props.focusReady ? $.set($.model).run(focusTitle) : $.model
  },
  subscriptions: ({ props, model }) => [
    HtmlSubscription.onWindow(
      "keydown",
      (payload) => {
        // Escape also leaves the decision when the pointer rests on the
        // maximize button but keyboard focus remains on a decision option.
        if (payload.defaultPrevented && model.hintOpen && payload.key === "Escape" &&
          navigationKeyIntent({ ...payload, defaultPrevented: false }) === "back") {
          return ReviewFrameMessage.DismissedHint()
        }
        const intent = navigationKeyIntent(payload)
        if (intent === undefined) return undefined
        if (intent === "back") return ReviewFrameMessage.PressedEscape()
        const reviewId = intent === "previous"
          ? props.previousId
          : props.nextId
        return reviewId === undefined
          ? undefined
          : ReviewFrameMessage.OpenedReview({ reviewId })
      },
      { preventDefault: true }
    )
  ],
  view: (h) => {
    const props = h.props
    const labels = props.labels
    const wide = props.wide
    const narrow = !wide
    const maximized = useMaximized(h)
    // The viewer has a height of its own to scroll in.
    const bounded = wide || maximized

    const upper = ScrollArea(h, {
      key: PANEL_KEY,
      class: Html.classNames(
        CLASSES.upperScroll,
        wide
          ? CLASSES.heightFull
          : CLASSES.overflowVisible
      ),
      children: [h.slots.panel]
    })

    const lower = props.hasLowerPanel
      ? ScrollArea(h, {
          key: LOWER_KEY,
          class: Html.classNames(
            CLASSES.lowerScroll,
            wide ? CLASSES.heightFull : CLASSES.lowerNarrow
          ),
          children: [h.slots.lowerPanel]
        })
      : undefined

    const sideContent = props.hasLowerPanel
      ? Resizable(h, {
          orientation: "vertical",
          class: Html.classNames(CLASSES.marks, narrow && CLASSES.marksNarrow),
          disabled: narrow,
          withHandle: true,
          handleLabel: labels.resizeMarks,
          panels: [
            {
              content: upper,
              defaultSize: props.layout.upperPct,
              minSize: props.layout.upperMinPct
            },
            ...(wide && lower !== undefined
              ? [{
                  content: lower,
                  defaultSize: 100 - props.layout.upperPct,
                  minSize: props.layout.upperMinPct
                }]
              : [])
          ]
        })
      : upper

    const side = h.div
      .class(
        CLASSES.side,
        narrow && CLASSES.sideNarrow,
        maximized && CLASSES.sideMaximized
      )
      .attrs({
        inert: maximized ? "" : undefined,
        "aria-hidden": maximized ? "true" : undefined
      })
      .children(sideContent)

    const viewerScroll = ScrollArea(h, {
      key: VIEWER_KEY,
      class: Html.classNames(
        CLASSES.viewerScroll,
        bounded ? CLASSES.fill : CLASSES.overflowVisible,
        props.ownScroll && wide && CLASSES.ownScroll
      ),
      orientation: bounded ? "both" : "vertical",
      children: [h.slots.content, narrow ? lower : undefined]
    })

    const viewer = h.div
      .class(
        CLASSES.viewer,
        wide && CLASSES.viewerWide,
        maximized && CLASSES.viewerMaximized
      )
      .children(
        maximized
          ? MaximizedBar(h, {
              title: props.title,
              exit: labels.exit,
              escape: labels.escape,
              exitRef: ExitButton,
              onExit: ReviewFrameMessage.PressedExit()
            })
          : undefined,
        viewerScroll
      )

    const columns = Resizable(h, {
      orientation: "horizontal",
      class: Html.classNames(
        CLASSES.columns,
        narrow && CLASSES.columnsNarrow
      ),
      disabled: narrow,
      withHandle: true,
      handleLabel: labels.resize,
      panels: [
        {
          content: viewer,
          defaultSize: props.layout.viewerPct,
          minSize: props.layout.viewerMinPct
        },
        {
          content: side,
          defaultSize: 100 - props.layout.viewerPct,
          minSizePx: props.layout.sideMinPx
        }
      ]
    })

    return h.section
      .class(
        CLASSES.root,
        wide && CLASSES.wide
      )
      .children(
        ReviewHeader(h, {
          title: props.title,
          issueKey: props.issueKey,
          sessionId: props.sessionId,
          labels,
          inQueue: props.inQueue,
          previousId: props.previousId,
          nextId: props.nextId,
          popup: props.popup,
          titleRef: TitleElement,
          maximizeRef: MaximizeButton,
          onBack: ReviewFrameMessage.PressedBack(),
          onOpen: (reviewId) =>
            ReviewFrameMessage.OpenedReview({ reviewId }),
          onMaximize: ReviewFrameMessage.PressedMaximize(),
          onHintChange: (open) => ReviewFrameMessage.ChangedHint({ open })
        }),
        h.div.class(CLASSES.layout).children(columns)
      )
  }
})

/**
 * The options of the review frame. The caller supplies the displayed review,
 * the reviews whose waiting queue gives its neighbours, the active layout,
 * every translated label and the two formatters of the dynamic queue texts.
 * `children` fills the viewer, `panel` the upper side panel and
 * `lowerPanel`, when given, the lower marks panel in the wide layout and the
 * content under the viewer in the narrow layout. The slots are ordinary view
 * content, so the caller can replace them freely.
 */
export interface ReviewFrameOptions<Msg, R = never> {
  readonly review: Review
  readonly reviews: ReadonlyArray<ReviewQueueEntry>
  readonly wide: boolean
  readonly layout: ReviewFrameLayout
  readonly labels: ReviewFrameLabels
  /**
   * Formats the position of a waiting review: `position` is one-based and
   * `total` is the number of waiting reviews.
   */
  readonly formatPosition: (position: number, total: number) => string
  /**
   * Formats the waiting-review count for a review that is not waiting for
   * the user, such as `3 waiting`, without markup.
   */
  readonly formatWaiting: (count: number) => string
  readonly children: View.Input<Msg, R>
  readonly panel: View.Input<Msg, R>
  readonly lowerPanel?: View.Input<Msg, R> | undefined
  /**
   * Whether the frame may focus its title. Defaults to `true`. A client that
   * covers the frame with a boot splash passes `false` while the splash is
   * shown and switches to `true` when it removes the splash, so the title
   * receives focus then. Without a splash the title is focused on mount.
   */
  readonly focusReady?: boolean | undefined
  /** The viewer fills the height it gets and scrolls its own parts. */
  readonly ownScroll?: boolean | undefined
  readonly popup?: ReviewFramePopup | undefined
  readonly onEmit?:
    | View.Child.Options<
      ReviewFrameShellProps,
      ReviewFrameEvents,
      NoInfer<Msg>
    >["onEmit"]
    | undefined
}

/**
 * The frame of one review: the header with the back button, the title, its
 * badges, the full-screen button and the queue navigation; and the resizable
 * layout with the viewer, the side panel and the optional lower panel. The
 * frame mounts the shared `ReviewDraftProvider` for the displayed review and
 * the `ReviewFrameStateProvider` around the shell and every slot, so content
 * inside the slots reads and updates the draft and reads whether the viewer
 * is in full screen; a change of review starts a new draft and leaves full
 * screen. The frame owns the full-screen state and the keyboard navigation,
 * reports every screen operation as a typed `ReviewFrameEvents` event, and
 * starts no network request.
 */
export const ReviewFrame = <Msg, R = never>(
  h: Html.H<Msg>,
  options: ReviewFrameOptions<Msg, R>
) => {
  const neighbours = waitingNeighbours(options.reviews, options.review.id)
  const inQueue = neighbours.index >= 0
  const labels: ReviewFrameTextLabels = {
    back: options.labels.back,
    kind: options.labels.kind,
    status: options.labels.status,
    full: options.labels.full,
    fullHint: options.labels.fullHint,
    exit: options.labels.exit,
    escape: options.labels.escape,
    queue: options.labels.queue,
    previous: options.labels.previous,
    next: options.labels.next,
    resize: options.labels.resize,
    resizeMarks: options.labels.resizeMarks,
    position: inQueue
      ? options.formatPosition(neighbours.index + 1, neighbours.total)
      : "",
    waiting: inQueue ? "" : options.formatWaiting(neighbours.total)
  }
  const props: ReviewFrameShellProps = {
    title: options.review.title,
    issueKey: options.review.issueKey,
    sessionId: options.review.sessionId,
    labels,
    inQueue,
    ...(neighbours.previousId === undefined
      ? {}
      : { previousId: neighbours.previousId }),
    ...(neighbours.nextId === undefined
      ? {}
      : { nextId: neighbours.nextId }),
    wide: options.wide,
    ownScroll: options.ownScroll === true,
    hasLowerPanel: options.lowerPanel !== undefined,
    focusReady: options.focusReady !== false,
    layout: options.layout,
    ...(options.popup === undefined ? {} : { popup: options.popup })
  }
  return ReviewDraftProvider(h, {
    key: `${options.review.id}:${String(options.review.rounds.at(-1)?.n ?? 0)}`,
    props: {},
    view: () =>
      ReviewFrameStateProvider(h, {
        props: {},
        view: () =>
          ReviewFrameShell(h, {
            props,
            ...(options.onEmit === undefined
              ? {}
              : { onEmit: options.onEmit }),
            slots: {
              content: options.children,
              panel: options.panel,
              ...(options.lowerPanel === undefined
                ? {}
                : { lowerPanel: options.lowerPanel })
            }
          })
      })
  })
}
