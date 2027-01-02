import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Frame, Shot } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import type { ReviewFactsFields } from "@easter-review-desk/ui-review-details/review-details"
import {
  ReviewQueueEntry,
  type ReviewFrameLabels,
  type ReviewFrameLayout
} from "@easter-review-desk/ui-review-frame/review-frame"
import { ReviewSidePanelLabels } from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import {
  createBatchScreen,
  BatchScreenConfig,
  BatchScreenEvents,
  BatchScreenLabels
} from "../src/batch.ts"

const authorLabels = {
  agent: "Agent",
  user: "You",
  initials: "YOU"
}

const frameLabels: ReviewFrameLabels = {
  back: "Back",
  kind: "Batch",
  status: "Waiting for you",
  full: "Full screen",
  fullHint: "Show the viewer on the whole screen",
  exit: "Exit full screen",
  escape: "Esc",
  queue: "Waiting queue",
  previous: "Previous waiting item",
  next: "Next waiting item",
  resize: "Resize panels",
  resizeMarks: "Resize marks"
}

const layout: ReviewFrameLayout = {
  viewerPct: 68,
  viewerMinPct: 28,
  sideMinPx: 210,
  upperPct: 55,
  upperMinPct: 20
}

const sidePanelLabels: ReviewSidePanelLabels = {
  tabs: {
    decision: "Decision",
    facts: "Facts"
  },
  decision: {
    options: "Options",
    recommended: "Recommended",
    comment: "Comment or requested change",
    accept: "Accept",
    change: "Accept with changes",
    reject: "Reject all",
    optionHint: "Choose an option to accept.",
    noteHint: "Add a comment to request changes or reject.",
    outcomes: {
      accepted: "Accepted",
      "accepted-with-changes": "Accepted with changes",
      rejected: "Rejected"
    }
  },
  statusLabel: "Waiting for an agent",
  comments: {
    addComment: "Add a comment",
    commentScope: "Where the comment appears",
    commentHint: "The comment is visible to the agent on the review.",
    send: "Send",
    author: authorLabels
  },
  rounds: {
    decided: "Decided",
    author: authorLabels
  },
  facts: {
    issue: "Issue",
    session: "Session",
    page: "Page",
    tags: "Tags",
    received: "Received"
  }
}

const screenLabels: BatchScreenLabels = {
  toolbar: {
    width: "Image width",
    all: "All"
  },
  grid: {
    verdict: {
      ok: "OK",
      needsChange: "Change needed"
    },
    empty: "No image to display",
    active: "Active",
    select: "Select"
  },
  detail: {
    ok: "OK",
    change: "Request a change",
    needsChange: "Change needed",
    markNote: "What do you see here?",
    drawHint: "Draw a box on the image.",
    comment: {
      title: "Comment on the whole image",
      hint: "This comment applies to the whole image. Saving it marks the image as “Change needed”.",
      save: "Save comment",
      cancel: "Cancel"
    },
    markList: {
      title: "Marks",
      empty: "No marks on this image",
      agent: "Agent",
      user: "You",
      edit: "Edit",
      delete: "Delete",
      color: "Mark color",
      colorNames: {
        red: "Red",
        blue: "Blue",
        green: "Green",
        yellow: "Yellow",
        purple: "Purple"
      },
      shape: "Mark shape",
      shapeNames: {
        rect: "Rectangle",
        ellipse: "Circle"
      },
      save: "Save",
      cancel: "Cancel"
    },
    question: {
      clearComment: "Delete the comment on this image?",
      clearHint:
        "The image will be marked as “OK”. The agent’s marks will stay in place.",
      cancel: "Cancel",
      confirm: "Delete"
    }
  },
  result: {
    restOk: "Approve remaining images",
    finish: "Finish review",
    decided: {
      returnToEditor: "Back to the editor",
      close: "Close",
      noneReviewed: "No images reviewed yet.",
      verdict: {
        ok: "OK",
        needsChange: "Change needed"
      }
    }
  }
}

const defaultConfig: BatchScreenConfig = {
  initialWidth: "all",
  acceptKey: "a",
  editKey: "x",
  cancelKey: "Escape"
}

const facts: ReviewFactsFields = {
  issueKey: "#135",
  issueTitle: "Review images and batches",
  sessionId: "session-135",
  page: "batch",
  tags: [],
  received: "just now"
}

const formatCommentsTab = (
  total: number
): [string, string, string] => ["Comments (", String(total), ")"]

const formatRoundsTab = (
  total: number
): [string, string, string] => ["Rounds (", String(total), ")"]

const makeShot = (id: string, width: number): Shot => ({
  id,
  src: "/media/" + id + ".png",
  width,
  measuredWidth: width,
  height: 480,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
})

interface FrameDetails {
  readonly verdict?: "ok" | "change"
  readonly note?: string
}

const makeFrame = (
  id: string,
  page: string,
  width: number,
  details: FrameDetails = {}
): Frame => ({
  id,
  page,
  shot: makeShot(id, width),
  ...(details.verdict === undefined ? {} : { verdict: details.verdict }),
  ...(details.note === undefined ? {} : { note: details.note })
})

const addressMarker: Marker = {
  id: "address-note",
  n: 1,
  author: "user",
  color: "purple",
  shape: "ellipse",
  x: 0.2,
  y: 0.21,
  w: 0.35,
  h: 0.07,
  note: "Tighten spacing",
  frameId: "address"
}

const serverMarker = (id: string, frameId: string, n: number): Marker => ({
  id,
  n,
  author: "agent",
  color: "red",
  shape: "rect",
  x: 0.1,
  y: 0.2,
  w: 0.2,
  h: 0.2,
  note: "Server mark",
  frameId
})

const makeFrames = (): [Frame, ...Frame[]] => [
  makeFrame("checkout", "Checkout", 640),
  makeFrame("cart", "Cart", 640, { verdict: "ok" }),
  makeFrame("address", "Address", 960, {
    verdict: "change",
    note: "Tighten spacing"
  }),
  makeFrame("confirmation", "Confirmation", 960)
]

const makeReviewFixture = (
  overrides: { readonly id?: string } = {}
): BatchReview => ({
  id: overrides.id ?? "review-batch",
  kind: "batch",
  title: "Checkout steps",
  question: "Check every page",
  issueKey: "#135",
  sessionId: "session-135",
  page: "batch",
  tags: [],
  status: "waiting-user",
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: [],
  options: [],
  markers: [addressMarker],
  comments: [],
  frames: makeFrames()
})

const acceptedFrame = (frame: Frame): Frame => ({
  id: frame.id,
  page: frame.page,
  shot: frame.shot,
  verdict: "ok"
})

const replaceFrame = (review: BatchReview, saved: Frame): BatchReview => {
  const mapped = review.frames.map((item) =>
    item.id === saved.id ? saved : item
  )
  const first = mapped[0]
  if (first === undefined) {
    throw new Error("The batch review needs a frame")
  }
  const frames: [Frame, ...Frame[]] = [first, ...mapped.slice(1)]
  return { ...review, frames }
}

const acceptFrame = (review: BatchReview, frame: Frame): BatchReview => {
  const saved = replaceFrame(review, acceptedFrame(frame))
  return {
    ...saved,
    markers: saved.markers.filter(
      (marker) => marker.frameId !== frame.id || marker.author !== "user"
    )
  }
}

const decideEveryFrame = (review: BatchReview): BatchReview => {
  let next = review
  for (const frame of review.frames) {
    if (frame.verdict === undefined) {
      next = replaceFrame(next, acceptedFrame(frame))
    }
  }
  return next
}

const reviewEntries = (
  review: BatchReview
): ReadonlyArray<ReviewQueueEntry> => [
  {
    id: review.id,
    status: review.status,
    createdAt: review.createdAt
  }
]

const HarnessProps = Schema.Struct({
  review: Batch,
  reviews: Schema.Array(ReviewQueueEntry),
  wide: Schema.Boolean,
  labels: BatchScreenLabels,
  sideLabels: ReviewSidePanelLabels,
  config: BatchScreenConfig,
  progressLabel: Schema.String,
  busy: Schema.optional(Schema.Boolean),
  blocked: Schema.optional(Schema.Boolean)
})

const BatchScreen = createBatchScreen(() => null)

const Harness = Html.component({
  name: "BatchScreenHarness",
  props: HarnessProps,
  model: Schema.Null,
  message: BatchScreenEvents,
  events: BatchScreenEvents
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) =>
    BatchScreen(h, {
      review: h.props.review,
      frame: {
        reviews: h.props.reviews,
        wide: h.props.wide,
        layout,
        labels: frameLabels,
        formatPosition: (position, total) =>
          String(position) + " / " + String(total),
        formatWaiting: (count) => String(count) + " waiting"
      },
      sidePanel: {
        labels: h.props.sideLabels,
        initialTab: "decision",
        comments: [],
        commentText: "",
        rounds: [],
        facts,
        formatComments: formatCommentsTab,
        formatRounds: formatRoundsTab
      },
      labels: h.props.labels,
      config: h.props.config,
      progressLabel: h.props.progressLabel,
      formatWidth: (width) => String(width) + " px",
      formatFrameLabel: (page, width) =>
        page + ", " + String(width) + " px",
      formatSelectLabel: (page, width) =>
        "Select " + page + ", " + String(width) + " px",
      formatMarkTarget: (n, label) => "Mark " + String(n) + ", " + label,
      formatMarkText: (n) => "Text of mark " + String(n),
      formatMarkEditLabel: (n) => "Edit mark " + String(n),
      formatMarkDeleteLabel: (n) => "Delete mark " + String(n),
      formatClearBoth: (count) =>
        "Delete the comment and " + String(count) +
        (count === 1 ? " mark" : " marks") + " on this image?",
      formatClearMarks: (count) =>
        "Delete " + String(count) + (count === 1 ? " mark" : " marks") +
        " on this image?",
      formatRemaining: (open) => String(open) + " remaining",
      formatReviewed: (count) => "Reviewed images (" + String(count) + ")",
      formatZoomLabel: (label) => "Enlarge " + label,
      formatReturnLabel: (page, width) =>
        "Return " + page + ", " + String(width) + " px",
      ...(h.props.busy === undefined ? {} : { busy: h.props.busy }),
      ...(h.props.blocked === undefined ? {} : { blocked: h.props.blocked }),
      onEmit: (event) => event
    })
})

interface HarnessInput {
  readonly review: BatchReview
  readonly reviews?: ReadonlyArray<ReviewQueueEntry> | undefined
  readonly wide?: boolean | undefined
  readonly labels?: BatchScreenLabels | undefined
  readonly sideLabels?: ReviewSidePanelLabels | undefined
  readonly config?: BatchScreenConfig | undefined
  readonly progressLabel?: string | undefined
  readonly busy?: boolean | undefined
  readonly blocked?: boolean | undefined
}

const makeHarnessProps = (input: HarnessInput) => ({
  review: input.review,
  reviews:
    input.reviews === undefined
      ? [...reviewEntries(input.review)]
      : [...input.reviews],
  wide: input.wide ?? true,
  labels: input.labels ?? screenLabels,
  sideLabels: input.sideLabels ?? sidePanelLabels,
  config: input.config ?? defaultConfig,
  progressLabel: input.progressLabel ?? "2 / 4 reviewed",
  ...(input.busy === undefined ? {} : { busy: input.busy }),
  ...(input.blocked === undefined ? {} : { blocked: input.blocked })
})

const detailRegion = Locator.attr("data-batch-detail", "true")
const detailRoot = Locator.inside(
  detailRegion,
  Locator.className("review-desk-batch-detail")
)
const detailHeading = Locator.inside(
  detailRegion,
  Locator.and(
    Locator.tag("h2"),
    Locator.className("review-desk-batch-detail-heading")
  )
)
const widthGroup = HtmlLocator.role("group", {
  name: screenLabels.toolbar.width
})
const allWidthButton = Locator.inside(
  widthGroup,
  HtmlLocator.role("button", { name: screenLabels.toolbar.all })
)
const wideButton = Locator.inside(
  widthGroup,
  HtmlLocator.role("button", { name: "960 px" })
)
const narrowButton = Locator.inside(
  widthGroup,
  HtmlLocator.role("button", { name: "640 px" })
)
const commentTextbox = HtmlLocator.role("textbox", {
  name: screenLabels.detail.comment.title
})
const commentSave = HtmlLocator.role("button", {
  name: screenLabels.detail.comment.save
})
const okButton = HtmlLocator.role("button", { name: /^OK/ })
const changeButton = HtmlLocator.role("button", { name: /^Request a change/ })
const markTextbox = HtmlLocator.role("textbox", {
  name: screenLabels.detail.markNote
})
const restOkButton = HtmlLocator.role("button", {
  name: screenLabels.result.restOk
})
const finishButton = HtmlLocator.role("button", {
  name: screenLabels.result.finish
})
const gridList = Locator.attr("data-batch-list", "true")
const selectConfirmation = HtmlLocator.role("button", {
  name: "Select Confirmation, 960 px"
})
const selectAddress = HtmlLocator.role("button", {
  name: "Select Address, 960 px"
})
const returnAddress = HtmlLocator.role("button", {
  name: "Return Address, 960 px"
})
const pictureCheckout = Locator.inside(
  detailRegion,
  Locator.and(
    Locator.tag("img"),
    Locator.attr("alt", "Checkout, 640 px")
  )
)
const pictureAddress = Locator.inside(
  detailRegion,
  Locator.and(
    Locator.tag("img"),
    Locator.attr("alt", "Address, 960 px")
  )
)
const deleteMarkOne = HtmlLocator.role("button", { name: "Delete mark 1" })
const editMarkOne = HtmlLocator.role("button", { name: "Edit mark 1" })
const editorNote = HtmlLocator.role("textbox", { name: "Text of mark 1" })
const markSave = HtmlLocator.role("button", {
  name: screenLabels.detail.markList.save
})
const fullScreenButton = HtmlLocator.role("button", {
  name: frameLabels.full
})
const exitButton = HtmlLocator.role("button", {
  name: new RegExp("^" + frameLabels.exit)
})
const queueNavigation = HtmlLocator.role("navigation", {
  name: frameLabels.queue
})
const decisionTab = HtmlLocator.role("tab", {
  name: sidePanelLabels.tabs.decision
})

const firstFrameId = (id: string) =>
  Locator.inside(detailRegion, Locator.attr("data-frame-id", id))

const drawnRect = { x: 0.25, y: 0.5, w: 0.5, h: 0.5 }

const rectAt = (
  left: number,
  top: number,
  width: number,
  height: number
): Html.Rect => ({
  x: left,
  y: top,
  width,
  height,
  top,
  right: left + width,
  bottom: top + height,
  left
})

const measuredHost = () =>
  Layer.merge(
    TestHost.layer(),
    TestHtmlHost.layer({
      measure: () => rectAt(0, 0, 100, 100)
    })
  )

const pointerAt = (
  x: number,
  y: number,
  pointerId = 1,
  button = 0
): Html.PointerPayload => ({
  button,
  x,
  y,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId,
  pointerType: "mouse"
})

const overlaySurface = Locator.className(
  "review-desk-picture-mark-overlay-surface"
)

const draftStarted = BatchScreenEvents.ReportedDraft({ active: true })
const draftEnded = BatchScreenEvents.ReportedDraft({ active: false })

describe("BatchScreen", () => {
  it.effect("renders the frame, side panel, decision slot, grid, toolbar and detail", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const otherEntry = {
        id: "other-review",
        status: "waiting-user" as const,
        createdAt: "2026-01-02T00:00:00.000Z"
      }
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          reviews: [...reviewEntries(review), otherEntry],
          progressLabel: "2 / 4 reviewed"
        })
      )

      yield* play.expect(Locator.className("review-desk-review-frame-own-scroll")).toExist()
      yield* play.expect(widthGroup).toExist()
      yield* play.expect(allWidthButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(wideButton).toExist()
      yield* play.expect(narrowButton).toExist()
      yield* play.expect(
        Locator.className("review-desk-batch-body-columns")
      ).toExist()
      yield* play.expect(gridList).toExist()
      yield* play.expect(selectConfirmation).toExist()
      yield* play.expect(selectAddress).toBeAbsent()
      yield* play.expect(detailHeading).toHaveText("Checkout · 640 px")
      yield* play.expect(firstFrameId("checkout")).toExist()
      yield* play.expect(detailRoot).toHaveAttribute("data-frame-id", "checkout")
      yield* play.expect(
        HtmlLocator.role("progressbar", { name: "2 / 4 reviewed" })
      ).toHaveCount(2)
      yield* play.expect(restOkButton).toBeEnabled()
      yield* play.expect(finishButton).toBeDisabled()
      yield* play.expect(decisionTab).toExist()
      yield* play.expect(
        Locator.inside(
          queueNavigation,
          Locator.tag("span")
        )
      ).toHaveText("1 / 2")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("forwards frame navigation and side panel tab events", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const otherEntry = {
        id: "other-review",
        status: "waiting-user" as const,
        createdAt: "2026-01-02T00:00:00.000Z"
      }
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          reviews: [...reviewEntries(review), otherEntry]
        })
      )

      yield* play.click(
        HtmlLocator.role("button", { name: frameLabels.next })
      )
      yield* play.click(
        HtmlLocator.role("button", { name: frameLabels.back })
      )
      yield* play.click(
        HtmlLocator.role("tab", { name: sidePanelLabels.tabs.facts })
      )
      expect(play.root.emitted).toStrictEqual([
        BatchScreenEvents.RequestedOpenReview({ reviewId: "other-review" }),
        BatchScreenEvents.RequestedBack(),
        BatchScreenEvents.SelectedTab({ tab: "facts" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("filters frames by width and selects the first open frame of the chosen width", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.click(wideButton)
      yield* play.expect(firstFrameId("confirmation")).toExist()
      yield* play.expect(detailHeading).toHaveText("Confirmation · 960 px")
      yield* play.expect(wideButton).toHaveAttribute("aria-pressed", "true")
      yield* play.click(narrowButton)
      yield* play.expect(firstFrameId("checkout")).toExist()
      yield* play.expect(detailHeading).toHaveText("Checkout · 640 px")
      yield* play.expect(narrowButton).toHaveAttribute("aria-pressed", "true")

      const narrowStart = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          config: { ...defaultConfig, initialWidth: 640 }
        })
      )
      yield* narrowStart.expect(narrowButton).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      yield* narrowStart.expect(firstFrameId("checkout")).toExist()

      const missingWidth = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          config: { ...defaultConfig, initialWidth: 1234 }
        })
      )
      yield* missingWidth.expect(allWidthButton).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      expect(play.root.emitted).toStrictEqual([])
      expect(narrowStart.root.emitted).toStrictEqual([])
      expect(missingWidth.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("moves selection with the arrow keys, focuses the detail and guards the keys", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.press("ArrowRight")
      yield* play.expect(firstFrameId("confirmation")).toExist()
      yield* play.expect(detailRegion).toBeFocused()
      yield* play.press("ArrowLeft")
      yield* play.expect(firstFrameId("checkout")).toExist()
      yield* play.expect(detailRegion).toBeFocused()
      yield* play.press("ArrowLeft")
      yield* play.expect(firstFrameId("checkout")).toExist()

      yield* play.press("ArrowRight", { ctrl: true })
      yield* play.expectIgnored()
      yield* play.press("ArrowRight", { meta: true })
      yield* play.expectIgnored()
      yield* play.press("ArrowRight", { repeat: true })
      yield* play.expectIgnored()
      yield* play.press("ArrowRight", { editable: true })
      yield* play.expectIgnored()
      yield* play.press("ArrowRight", { modal: true })
      yield* play.expectIgnored()
      yield* play.press("ArrowRight", { alt: true })
      yield* play.expectIgnored()
      yield* play.expect(firstFrameId("checkout")).toExist()

      yield* play.press("ArrowRight")
      yield* play.expect(firstFrameId("confirmation")).toExist()
      yield* play.expect(detailRegion).toBeFocused()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("locks the width and selection while a note draft is open, saves it and cancels it with Escape", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.expect(commentSave).toBeDisabled()
      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Check the amount")
      yield* play.expect(commentTextbox).toHaveValue("Check the amount")
      yield* play.expect(commentSave).toBeEnabled()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.expect(selectConfirmation).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(selectConfirmation, "click", {})
      yield* play.expectIgnored()
      yield* play.expect(restOkButton).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(restOkButton, "click", {})
      yield* play.expectIgnored()

      yield* play.press("ArrowRight")
      yield* play.expectIgnored()
      yield* play.expect(firstFrameId("checkout")).toExist()

      yield* play.press("Escape")
      yield* play.expect(commentTextbox).toHaveValue("")
      yield* play.expect(commentSave).toBeDisabled()
      yield* play.expect(wideButton).toBeEnabled()
      yield* play.expect(restOkButton).toBeEnabled()
      yield* play.expect(detailRegion).toBeFocused()

      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Check the amount")
      yield* play.click(commentSave)
      expect(play.root.emitted).toStrictEqual([
        draftStarted, draftEnded, draftStarted,
        BatchScreenEvents.RequestedSaveNote({
          frameId: "checkout",
          note: "Check the amount"
        })
      ])
      yield* play.expect(wideButton).toBeDisabled()

      const checkout = review.frames[0]
      const savedReview = replaceFrame(review, {
        ...checkout,
        verdict: "change",
        note: "Check the amount"
      })
      play.root.setProps(
        makeHarnessProps({ review: savedReview })
      )
      yield* TestHost.settle
      yield* play.expect(commentTextbox).toHaveValue("Check the amount")
      yield* play.expect(commentSave).toBeDisabled()
      yield* play.expect(wideButton).toBeEnabled()
      yield* play.expect(detailRoot).toHaveAttribute(
        "data-frame-id",
        "checkout"
      )
      expect(play.root.emitted).toStrictEqual([
        draftStarted, draftEnded, draftStarted,
        BatchScreenEvents.RequestedSaveNote({
          frameId: "checkout",
          note: "Check the amount"
        }),
        draftEnded
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens a mark draft, locks the screen and cancels it with Escape", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.fire(pictureCheckout, "load")
      yield* play.click(changeButton)
      yield* play.expect(markTextbox).toExist()
      yield* play.expect(markTextbox).toBeFocused()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.expect(selectConfirmation).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(selectConfirmation, "click", {})
      yield* play.expectIgnored()
      yield* play.expect(restOkButton).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(restOkButton, "click", {})
      yield* play.expectIgnored()
      yield* play.press("Escape", { editable: false })
      yield* play.expect(markTextbox).toBeAbsent()
      yield* play.expect(wideButton).toBeEnabled()
      yield* play.expect(restOkButton).toBeEnabled()
      yield* play.expect(detailRegion).toBeFocused()
      expect(play.root.emitted).toStrictEqual([draftStarted, draftEnded])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("returns to a decided frame, switches to all widths and forwards mark delete and update requests", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          config: { ...defaultConfig, initialWidth: 640 }
        })
      )

      yield* play.expect(narrowButton).toHaveAttribute("aria-pressed", "true")
      yield* play.click(returnAddress)
      yield* play.expect(allWidthButton).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      yield* play.expect(firstFrameId("address")).toExist()
      yield* play.expect(detailRegion).toBeFocused()
      yield* play.fire(pictureAddress, "load")

      yield* play.click(editMarkOne)
      yield* play.expect(editorNote).toExist()
      yield* play.expect(editorNote).toBeFocused()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.type(editorNote, "Spacing and rhythm")
      yield* play.click(markSave)
      const updateEvent = BatchScreenEvents.RequestedUpdateMark({
        reviewId: "review-batch",
        frameId: "address",
        markerId: "address-note",
        change: {
          note: "Spacing and rhythm",
          color: "purple",
          shape: "ellipse"
        }
      })
      expect(play.root.emitted).toStrictEqual([draftStarted, updateEvent])

      const updatedMarker: Marker = {
        ...addressMarker,
        note: "Spacing and rhythm"
      }
      play.root.setProps(
        makeHarnessProps({
          review: { ...review, markers: [updatedMarker] }
        })
      )
      yield* TestHost.settle
      yield* play.expect(detailRegion).toBeFocused()
      yield* play.click(deleteMarkOne)
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        updateEvent,
        draftEnded, draftStarted,
        BatchScreenEvents.RequestedDeleteMark({
          reviewId: "review-batch",
          frameId: "address",
          markerId: "address-note"
        })
      ])
      yield* play.expect(wideButton).toBeDisabled()
      play.root.setProps(makeHarnessProps({
        review: { ...review, markers: [updatedMarker, serverMarker("agent", "checkout", 2)] }
      }))
      yield* TestHost.settle
      yield* play.expect(wideButton).toBeDisabled()
      play.root.setProps(makeHarnessProps({ review: { ...review, markers: [] } }))
      yield* TestHost.settle
      yield* play.expect(wideButton).toBeEnabled()
      expect(play.root.emitted.at(-1)).toStrictEqual(draftEnded)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("accepts a frame directly and advances to the next open frame after the accepted frame arrives", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.fire(pictureCheckout, "load")
      yield* play.click(okButton)
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        BatchScreenEvents.RequestedAccept({ frameId: "checkout" })
      ])

      const checkout = review.frames[0]
      const acceptedReview = acceptFrame(review, checkout)
      play.root.setProps(
        makeHarnessProps({ review: acceptedReview })
      )
      yield* TestHost.settle
      yield* play.expect(firstFrameId("confirmation")).toExist()
      yield* play.expect(detailRegion).toBeFocused()
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        BatchScreenEvents.RequestedAccept({ frameId: "checkout" }),
        draftEnded
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("forwards approve-remaining and finish requests, locks while busy and hides the decision slot after finishing", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.fire(pictureCheckout, "load")
      yield* play.expect(restOkButton).toBeEnabled()
      yield* play.expect(finishButton).toBeDisabled()
      yield* play.click(restOkButton)
      expect(play.root.emitted).toStrictEqual([
        BatchScreenEvents.RequestedAcceptRemaining()
      ])

      play.root.setProps(makeHarnessProps({ review, busy: true }))
      yield* TestHost.settle
      yield* play.expect(restOkButton).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(restOkButton, "click", {})
      yield* play.expectIgnored()
      yield* play.expect(finishButton).toBeDisabled()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.expect(commentTextbox).toBeDisabled()
      yield* play.focus(HtmlLocator.role("button", { name: frameLabels.back }))
      yield* play.press("a")
      yield* play.expect(commentTextbox).toBeDisabled()
      expect(play.root.emitted).toStrictEqual([
        BatchScreenEvents.RequestedAcceptRemaining()
      ])

      const decided = decideEveryFrame(review)
      play.root.setProps(makeHarnessProps({ review: decided }))
      yield* TestHost.settle
      yield* play.expect(restOkButton).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(restOkButton, "click", {})
      yield* play.expectIgnored()
      yield* play.expect(finishButton).toBeEnabled()
      yield* play.expect(commentTextbox).toBeEnabled()
      yield* play.click(finishButton)
      expect(play.root.emitted).toStrictEqual([
        BatchScreenEvents.RequestedAcceptRemaining(),
        BatchScreenEvents.RequestedFinish()
      ])

      play.root.setProps(makeHarnessProps({ review: decided, blocked: true }))
      yield* TestHost.settle
      yield* play.expect(restOkButton).toHaveAttribute("aria-disabled", "true")
      yield* play.fire(restOkButton, "click", {})
      yield* play.expectIgnored()
      yield* play.expect(finishButton).toBeDisabled()

      play.root.setProps(
        makeHarnessProps({
          review: { ...decided, status: "waiting-agent" }
        })
      )
      yield* TestHost.settle
      yield* play.expect(restOkButton).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("progressbar", { name: "2 / 4 reviewed" })
      ).toHaveCount(1)
      expect(play.root.emitted).toStrictEqual([
        BatchScreenEvents.RequestedAcceptRemaining(),
        BatchScreenEvents.RequestedFinish()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates labels and key configuration from the parent", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )
      yield* play.fire(pictureCheckout, "load")

      const updatedLabels: BatchScreenLabels = {
        ...screenLabels,
        toolbar: {
          ...screenLabels.toolbar,
          width: "Image width (updated)"
        },
        detail: {
          ...screenLabels.detail,
          ok: "Rendben"
        }
      }
      play.root.setProps(
        makeHarnessProps({
          review,
          labels: updatedLabels,
          config: { ...defaultConfig, acceptKey: "q" }
        })
      )
      yield* TestHost.settle

      yield* play.expect(
        HtmlLocator.role("group", { name: "Image width (updated)" })
      ).toExist()
      const updatedOk = HtmlLocator.role("button", { name: /^Rendben/ })
      yield* play.expect(updatedOk).toExist()
      yield* play.expect(
        Locator.inside(updatedOk, Locator.attr("data-slot", "kbd"))
      ).toHaveText("Q")

      yield* play.press("a")
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])
      yield* play.press("q")
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        BatchScreenEvents.RequestedAccept({ frameId: "checkout" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("resets the width, drafts and selection when the review changes", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Draft comment")
      yield* play.expect(wideButton).toBeDisabled()

      const nextReview = makeReviewFixture({ id: "review-batch-2" })
      play.root.setProps(makeHarnessProps({ review: nextReview }))
      yield* TestHost.settle
      yield* play.expect(firstFrameId("checkout")).toExist()
      yield* play.expect(commentTextbox).toHaveValue("")
      yield* play.expect(wideButton).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([draftStarted, draftEnded])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("enters and leaves full screen, hiding the toolbar and grid and focusing the detail", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.click(fullScreenButton)
      yield* play.expect(widthGroup).toBeAbsent()
      yield* play.expect(gridList).toBeAbsent()
      yield* play.expect(detailRegion).toBeFocused()
      yield* play.click(exitButton)
      yield* play.expect(widthGroup).toExist()
      yield* play.expect(gridList).toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps a pending note draft when another frame receives a server mark and the save fails", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          config: { ...defaultConfig, initialWidth: 640 }
        })
      )

      yield* play.click(returnAddress)
      yield* play.fire(pictureAddress, "load")
      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Tighten the spacing")
      yield* play.click(commentSave)
      const saveNote = BatchScreenEvents.RequestedSaveNote({
        frameId: "address",
        note: "Tighten the spacing"
      })
      expect(play.root.emitted).toStrictEqual([draftStarted, saveNote])

      play.root.setProps(makeHarnessProps({ review, busy: true }))
      yield* TestHost.settle
      yield* play.expect(commentTextbox).toBeDisabled()

      const withServerMark: BatchReview = {
        ...review,
        markers: [
          ...review.markers,
          serverMarker("checkout-server", "checkout", 2)
        ]
      }
      play.root.setProps(
        makeHarnessProps({ review: withServerMark, busy: true })
      )
      yield* TestHost.settle
      yield* play.expect(commentTextbox).toHaveValue("Tighten the spacing")

      play.root.setProps(
        makeHarnessProps({ review: withServerMark, busy: false })
      )
      yield* TestHost.settle
      yield* play.expect(commentTextbox).toHaveValue("Tighten the spacing")
      yield* play.expect(commentSave).toBeEnabled()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.click(commentSave)
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        saveNote,
        saveNote
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps a pending mark draft when another frame receives a server mark and the save fails", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.fire(pictureCheckout, "load")
      yield* play.click(changeButton)
      yield* play.fire(overlaySurface, "pointerdown", pointerAt(25, 50))
      yield* play.fire(overlaySurface, "pointermove", pointerAt(50, 75))
      yield* play.fire(overlaySurface, "pointerup", pointerAt(75, 100))
      yield* play.type(markTextbox, "Align button")
      yield* play.expect(markSave).toBeEnabled()
      yield* play.click(markSave)
      const saveMark = BatchScreenEvents.RequestedSaveMark({
        frameId: "checkout",
        note: "Align button",
        rect: drawnRect,
        pen: { color: defaultMarkColor, shape: "rect" }
      })
      expect(play.root.emitted).toStrictEqual([draftStarted, saveMark])

      play.root.setProps(makeHarnessProps({ review, busy: true }))
      yield* TestHost.settle
      yield* play.expect(markTextbox).toBeDisabled()

      const withServerMark: BatchReview = {
        ...review,
        markers: [
          ...review.markers,
          serverMarker("confirmation-server", "confirmation", 2)
        ]
      }
      play.root.setProps(
        makeHarnessProps({ review: withServerMark, busy: true })
      )
      yield* TestHost.settle
      yield* play.expect(markTextbox).toHaveValue("Align button")

      play.root.setProps(
        makeHarnessProps({ review: withServerMark, busy: false })
      )
      yield* TestHost.settle
      yield* play.expect(markTextbox).toHaveValue("Align button")
      yield* play.expect(markSave).toBeEnabled()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.click(markSave)
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        saveMark,
        saveMark
      ])

      const saved: Marker = {
        ...drawnRect,
        frameId: "checkout",
        author: "user",
        id: "checkout-saved",
        n: 3,
        color: defaultMarkColor,
        shape: "rect",
        note: "Align button"
      }
      const unrelated = { ...saved, id: "different", note: "Align heading" }
      const refreshed = {
        ...withServerMark,
        markers: [...withServerMark.markers, unrelated]
      }
      play.root.setProps(makeHarnessProps({ review: refreshed }))
      yield* TestHost.settle
      yield* play.expect(markTextbox).toHaveValue("Align button")
      yield* play.expect(wideButton).toBeDisabled()
      play.root.setProps(makeHarnessProps({
        review: { ...refreshed, markers: [...refreshed.markers, saved] }
      }))
      yield* TestHost.settle
      yield* play.expect(markTextbox).toBeAbsent()
      yield* play.expect(wideButton).toBeEnabled()
      yield* play.expect(detailRegion).toBeFocused()
      expect(play.root.emitted).toStrictEqual([draftStarted, saveMark, saveMark, draftEnded])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("keeps a pending mark edit when another frame receives a server mark and the save fails", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({
          review,
          config: { ...defaultConfig, initialWidth: 640 }
        })
      )

      yield* play.click(returnAddress)
      yield* play.fire(pictureAddress, "load")
      yield* play.click(editMarkOne)
      yield* play.type(editorNote, "Spacing and rhythm")
      yield* play.click(markSave)
      const updateMark = BatchScreenEvents.RequestedUpdateMark({
        reviewId: "review-batch",
        frameId: "address",
        markerId: "address-note",
        change: {
          note: "Spacing and rhythm",
          color: "purple",
          shape: "ellipse"
        }
      })
      expect(play.root.emitted).toStrictEqual([draftStarted, updateMark])

      play.root.setProps(makeHarnessProps({ review, busy: true }))
      yield* TestHost.settle

      const withServerMark: BatchReview = {
        ...review,
        markers: [
          ...review.markers,
          serverMarker("checkout-server", "checkout", 2)
        ]
      }
      play.root.setProps(
        makeHarnessProps({ review: withServerMark, busy: true })
      )
      yield* TestHost.settle
      yield* play.expect(editorNote).toHaveValue("Spacing and rhythm")

      play.root.setProps(
        makeHarnessProps({ review: withServerMark, busy: false })
      )
      yield* TestHost.settle
      yield* play.expect(editorNote).toHaveValue("Spacing and rhythm")
      yield* play.expect(markSave).toBeEnabled()
      yield* play.expect(wideButton).toBeDisabled()
      yield* play.click(markSave)
      expect(play.root.emitted).toStrictEqual([
        draftStarted,
        updateMark,
        updateMark
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("selects the next open frame after a direct accept arrives during busy and busy clears", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      yield* play.fire(pictureCheckout, "load")
      yield* play.click(okButton)
      const accept = BatchScreenEvents.RequestedAccept({ frameId: "checkout" })
      expect(play.root.emitted).toStrictEqual([draftStarted, accept])

      play.root.setProps(makeHarnessProps({ review, busy: true }))
      yield* TestHost.settle
      const acceptedReview = acceptFrame(review, review.frames[0])
      play.root.setProps(
        makeHarnessProps({ review: acceptedReview, busy: true })
      )
      yield* TestHost.settle

      play.root.setProps(
        makeHarnessProps({ review: acceptedReview, busy: false })
      )
      yield* TestHost.settle
      yield* play.expect(firstFrameId("confirmation")).toExist()
      yield* play.expect(firstFrameId("checkout")).toBeAbsent()
      yield* play.expect(detailHeading).toHaveText("Confirmation · 960 px")
      yield* play.expect(detailRegion).toBeFocused()
      expect(play.root.emitted).toStrictEqual([draftStarted, accept, draftEnded])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("does not transfer a draft to another picture when its frame disappears", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(Harness, makeHarnessProps({ review }))
      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Only for checkout")
      yield* play.expect(commentSave).toBeEnabled()
      const replacement = makeFrame("payment", "Payment", 640)
      play.root.setProps(makeHarnessProps({
        review: { ...review, frames: [replacement], markers: [] }
      }))
      yield* TestHost.settle
      yield* play.expect(firstFrameId("payment")).toExist()
      yield* play.expect(commentTextbox).toHaveValue("")
      yield* play.expect(commentSave).toBeDisabled()
      expect(play.root.emitted).toStrictEqual([draftStarted, draftEnded])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("releases the edit when a mark is removed while its save is pending", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(Harness, makeHarnessProps({ review }))
      yield* play.click(returnAddress)
      yield* play.fire(pictureAddress, "load")
      yield* play.click(editMarkOne)
      yield* play.type(editorNote, "Update the shipping field")
      yield* play.click(markSave)
      play.root.setProps(makeHarnessProps({ review, busy: true }))
      yield* TestHost.settle
      const refreshed = { ...review, markers: [] }
      play.root.setProps(makeHarnessProps({ review: refreshed, busy: true }))
      yield* TestHost.settle
      yield* play.expect(editorNote).toBeAbsent()
      yield* play.expect(wideButton).toBeDisabled()
      play.root.setProps(makeHarnessProps({ review: refreshed, busy: false }))
      yield* TestHost.settle
      yield* play.expect(wideButton).toBeEnabled()
      expect(play.root.emitted.at(-1)).toStrictEqual(draftEnded)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports an open note draft to the parent on state changes and clears it with Escape", () =>
    Effect.gen(function*() {
      const review = makeReviewFixture()
      const play = yield* HtmlPlay.make(
        Harness,
        makeHarnessProps({ review })
      )

      expect(play.root.emitted).toStrictEqual([])
      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Check the amount")
      yield* play.expect(commentTextbox).toHaveValue("Check the amount")
      expect(play.root.emitted).toStrictEqual([draftStarted])

      yield* play.type(commentTextbox, "Check the amount again")
      yield* play.expect(commentTextbox).toHaveValue("Check the amount again")
      expect(play.root.emitted).toStrictEqual([draftStarted])

      yield* play.press("Escape")
      yield* play.expect(commentTextbox).toHaveValue("")
      yield* play.expect(commentSave).toBeDisabled()
      yield* play.expect(wideButton).toBeEnabled()
      yield* play.expect(detailRegion).toBeFocused()
      expect(play.root.emitted).toStrictEqual([draftStarted, draftEnded])

      yield* play.focus(commentTextbox)
      yield* play.type(commentTextbox, "Second draft")
      expect(play.root.emitted).toStrictEqual([draftStarted, draftEnded, draftStarted])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
