import { describe, expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestHtmlHost,
  TestMediaQueries
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Side, Shot } from "@easter-review-desk/domain-schemas/media"
import {
  BeforeAfter,
  ReferenceVsOurs,
  Single,
  SpecVsResult
} from "@easter-review-desk/domain-schemas/review"
import type { ImageReview } from "@easter-review-desk/review-state/lib/image-view"
import type { ReviewDecisionLabels } from "@easter-review-desk/ui-review-decision/review-decision"
import type {
  ReviewCommentsLabels,
  ReviewFactsLabels,
  ReviewRoundsLabels
} from "@easter-review-desk/ui-review-details/review-details"
import type {
  ReviewFrameLabels,
  ReviewFrameLayout,
  ReviewFrameOptions
} from "@easter-review-desk/ui-review-frame/review-frame"
import type {
  ReviewSidePanelLabels,
  ReviewSidePanelOptions
} from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import {
  isReviewImageTranslate,
  ReviewImageScreen
} from "../src/review-image.ts"
import type {
  ReviewImageConfig,
  ReviewImageLabels,
  ReviewImageScreenEmit,
  ReviewImageScreenEvents,
  ReviewImageTranslate
} from "../src/review-image.ts"

const colors = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  purple: "Purple"
}

const shapes = {
  rect: "Rectangle",
  ellipse: "Circle"
}

const labels: ReviewImageLabels = {
  toolbar: {
    width: "Width",
    view: "View",
    size: "Size",
    markTitle: "Marks",
    drawToggle: "Draw box",
    toggleHint: "Show or hide marks",
    drawHint: "Draw a box on the image",
    marksHint: "Marks appear in the side and stack views",
    settings: "Image settings",
    settingsHint: "Changes appear immediately",
    close: "Close settings",
    done: "Done",
    draw: "Draw",
    cancel: "Cancel drawing",
    mobileHint: "You can add marks in the side or stack view"
  },
  views: {
    side: { label: "Side by side", hint: "Side hint" },
    stack: { label: "Stacked", hint: "Stack hint" },
    slider: { label: "Slider", hint: "Slider hint" },
    fade: { label: "Fade", hint: "Fade hint" },
    difference: { label: "Difference", hint: "Difference hint" }
  },
  imageViews: {
    missing: "No image at this width",
    compare: "Compare sides",
    fadeAmount: "Fade amount",
    explainDifference: "Black matches and bright differs",
    heightMismatch: "The heights differ"
  },
  warnings: {
    widthMismatch: "Width mismatch"
  },
  form: {
    note: "What do you see here?",
    save: "Save",
    cancel: "Cancel",
    color: "Mark color",
    shape: "Mark shape",
    colorNames: colors,
    shapeNames: shapes
  },
  list: {
    title: "Marks",
    empty: "No image marks",
    agent: "Agent",
    user: "You",
    edit: "Edit",
    delete: "Delete",
    color: "Mark color",
    colorNames: colors,
    shape: "Mark shape",
    shapeNames: shapes,
    save: "Save",
    cancel: "Cancel"
  }
}

const frameLabels: ReviewFrameLabels = {
  back: "Back",
  kind: "Before and after",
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

const frameLayout: ReviewFrameLayout = {
  viewerPct: 68,
  viewerMinPct: 28,
  sideMinPx: 210,
  upperPct: 55,
  upperMinPct: 20
}

const author = { agent: "Agent", user: "You", initials: "YOU" }

const decisionLabels: ReviewDecisionLabels = {
  options: "Options",
  recommended: "Recommended",
  comment: "Comment",
  accept: "Accept",
  change: "Accept with changes",
  reject: "Reject",
  optionHint: "Choose an option",
  noteHint: "Add a comment",
  outcomes: {
    accepted: "Accepted",
    "accepted-with-changes": "Accepted with changes",
    rejected: "Rejected"
  }
}

const commentsLabels: ReviewCommentsLabels = {
  addComment: "Add comment",
  commentScope: "Whole review",
  commentHint: "Comment hint",
  send: "Send",
  author
}

const roundsLabels: ReviewRoundsLabels = { decided: "Decided", author }

const factsLabels: ReviewFactsLabels = {
  issue: "Issue",
  session: "Session",
  page: "Page",
  tags: "Tags",
  received: "Received"
}

const sidePanelLabels: ReviewSidePanelLabels = {
  tabs: { decision: "Decision", facts: "Facts" },
  decision: decisionLabels,
  statusLabel: "Waiting for you",
  comments: commentsLabels,
  rounds: roundsLabels,
  facts: factsLabels
}

const translate: ReviewImageTranslate = (...[key, values]) => {
  switch (key) {
    case "editors.pixels":
      return String(values.width) + " px"
    case "editors.image.widthHint":
      return "Width hint " + String(values.width)
    case "editors.fit":
      return "Fit"
    case "editors.image.fitHint":
      return "Fit hint"
    case "editors.image.originalHint":
      return "Original hint"
    case "editors.image.doubleHint":
      return "Double hint"
    case "editors.image.zoomHint":
      return "Zoom " + String(values.zoom) + " hint"
    case "editors.image.compare":
      return (
        "Compare " +
        values.first +
        " and " +
        values.second
      )
    case "editors.image.draft":
      return values.label + ", " + String(values.width) + " px"
    case "editors.image.measured":
      return (
        "<part>" +
        values.label +
        "</part>: specified <part>" +
        String(values.width) +
        "</part>, measured <part>" +
        String(values.measured) +
        "</part>"
      )
    case "editors.mark.target":
      return "Mark " + String(values.n) + ", " + values.label
    case "editors.mark.text":
      return "Text of mark " + String(values.n)
    case "editors.mark.editLabel":
      return "Edit mark " + String(values.n)
    case "editors.mark.deleteLabel":
      return "Delete mark " + String(values.n)
    default:
      return ""
  }
}

const config: ReviewImageConfig = {
  layout: "side",
  zoom: "fit",
  zooms: ["fit", 100, 200],
  opacityPct: 50,
  comparison: {
    defaultValue: 50,
    step: 1,
    interaction: "drag",
    orientation: "horizontal"
  },
  cancelKey: "Escape",
  mobileQuery: "(max-width: 767px)",
  popup: { sideOffset: 4, alignOffset: 0 }
}

const shot = (
  id: string,
  width: number,
  measuredWidth = width,
  height = 360
): Shot => ({
  id,
  src: "https://example.test/" + id + ".png",
  width,
  measuredWidth,
  height,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
})

const sideBefore: Side = {
  id: "a",
  label: "Before",
  shots: [
    shot("before-640", 640),
    shot("before-960", 960, 948)
  ]
}

const sideAfter: Side = {
  id: "b",
  label: "After",
  shots: [shot("after-640", 640)]
}

const agentMarker: Marker = {
  id: "title-note",
  n: 1,
  author: "agent",
  sideId: "b",
  width: 640,
  x: 0.18,
  y: 0.2,
  w: 0.45,
  h: 0.1,
  note: "Tighten spacing"
}

const userMarker: Marker = {
  id: "user-2",
  n: 2,
  author: "user",
  color: "purple",
  shape: "ellipse",
  sideId: "b",
  width: 640,
  x: 0.5,
  y: 0.5,
  w: 0.25,
  h: 0.25,
  note: "Existing note"
}

const savedMarker: Marker = {
  id: "mark-user",
  n: 2,
  author: "user",
  color: "green",
  shape: "ellipse",
  sideId: "b",
  width: 640,
  x: 0.25,
  y: 0.25,
  w: 0.5,
  h: 0.5,
  note: "Spacing"
}

const pairedReview = (
  markers: ReadonlyArray<Marker> = [agentMarker],
  status: "waiting-user" | "waiting-agent" = "waiting-user"
): ImageReview => ({
  id: "review-1",
  kind: "before-after",
  title: "Check the layout",
  question: "Is the spacing right?",
  issueKey: "SHOP-101",
  sessionId: "session-135",
  page: "Checkout",
  tags: ["mobile"],
  status,
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: [],
  options: [],
  markers: [...markers],
  comments: [],
  sides: [sideBefore, sideAfter]
})

const otherPairedReview = (
  markers: ReadonlyArray<Marker> = [agentMarker]
): ImageReview => ({
  ...pairedReview(markers),
  id: "review-2",
  title: "Another layout check"
})

const singleReview = (
  markers: ReadonlyArray<Marker>,
  status: "waiting-user" | "waiting-agent"
): ImageReview => ({
  id: "review-single",
  kind: "single",
  title: "Single picture",
  question: "Is this right?",
  issueKey: "SHOP-102",
  sessionId: "session-135",
  page: "Checkout",
  tags: [],
  status,
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: [],
  options: [],
  markers: [...markers],
  comments: [],
  sides: [sideBefore]
})

const TestReview = Schema.Union([
  BeforeAfter,
  SpecVsResult,
  ReferenceVsOurs,
  Single
])

const ReviewHarnessProps = Schema.Struct({ review: TestReview })

const HarnessMessage = UiSchema.TaggedEnum({
  Seen: { tag: Schema.String, detail: Schema.String },
  ReportedDraft: { active: Schema.Boolean }
})
type HarnessMessage = typeof HarnessMessage.Type

const HarnessEvents = UiSchema.TaggedEnum({
  Seen: { tag: Schema.String, detail: Schema.String },
  ReportedDraft: { active: Schema.Boolean }
})

const describeEvent = (event: ReviewImageScreenEvents): string => {
  switch (event._tag) {
    case "RequestedOpenReview":
      return event.reviewId
    case "RequestedBack":
      return ""
    case "SelectedTab":
      return event.tab
    case "RequestedDecision":
      return (
        event.outcome +
        ":" +
        event.note +
        (event.optionId === undefined ? "" : ":" + event.optionId)
      )
    case "ChangedNote":
      return event.note
    case "ChangedComment":
      return event.text
    case "RequestedComment":
      return event.text
    case "FailedImageMark":
      return (
        event.operation +
        ":" +
        (event.error instanceof Error ? event.error.message : String(event.error))
      )
    default:
      return ""
  }
}

const frameOptions = (
  review: ImageReview
): Omit<
  ReviewFrameOptions<never>,
  "children" | "panel" | "review" | "onEmit"
> => ({
  reviews: [review],
  wide: true,
  layout: frameLayout,
  labels: frameLabels,
  formatPosition: (position: number, total: number) =>
    String(position) + " / " + String(total),
  formatWaiting: (count: number) => String(count) + " waiting",
  focusReady: false
})

const sidePanelOptions = (
  review: ImageReview
): Omit<ReviewSidePanelOptions<never>, "review" | "decisionSlot" | "onEmit"> => ({
  labels: sidePanelLabels,
  initialTab: "decision",
  comments: [],
  commentText: "",
  rounds: [],
  facts: {
    issueKey: review.issueKey,
    sessionId: review.sessionId,
    page: review.page,
    tags: review.tags,
    received: "now"
  },
  formatComments: (total: number) => ["Comments (", String(total), ")"] as const,
  formatRounds: (total: number) => ["Rounds (", String(total), ")"] as const
})

interface HarnessOptions {
  readonly labels?: ReviewImageLabels
  readonly config?: ReviewImageConfig
  readonly translate?: ReviewImageTranslate
  readonly emit?: "callback" | "object"
  readonly captureReportedDraft?: boolean
}

const makeHarness = (
  baseReview: ImageReview,
  options: HarnessOptions = {}
) => {
  const screenLabels = options.labels ?? labels
  const screenConfig = options.config ?? config
  const screenTranslate = options.translate ?? translate
  const frame = frameOptions(baseReview)
  const sidePanel = sidePanelOptions(baseReview)
  const emitMode = options.emit ?? "callback"
  const captureReportedDraft = options.captureReportedDraft === true
  return Html.component({
    name: "ReviewImageScreenHarness",
    props: ReviewHarnessProps,
    model: Schema.Null,
    message: HarnessMessage,
    events: HarnessEvents
  }).make({
    init: () => null,
    update: ($, message) =>
      $.emit(
        message._tag === "ReportedDraft"
          ? HarnessEvents.ReportedDraft({ active: message.active })
          : HarnessEvents.Seen({
              tag: message.tag,
              detail: message.detail
            })
      ),
    view: (h) => {
      const seen = (
        event: ReviewImageScreenEvents
      ): HarnessMessage | undefined => {
        if (event._tag === "ReportedDraft") {
          return captureReportedDraft
            ? HarnessMessage.ReportedDraft({ active: event.active })
            : undefined
        }
        return HarnessMessage.Seen({
          tag: event._tag,
          detail: describeEvent(event)
        })
      }
      const onEmit: ReviewImageScreenEmit<HarnessMessage> =
        emitMode === "callback"
          ? (event) => seen(event)
          : {
              RequestedOpenReview: (event) => seen(event),
              RequestedBack: (event) => seen(event),
              SelectedTab: (event) => seen(event),
              RequestedDecision: (event) => seen(event),
              ChangedNote: (event) => seen(event),
              ChangedComment: (event) => seen(event),
              RequestedComment: (event) => seen(event),
              FailedImageMark: (event) => seen(event),
              ReportedDraft: (event) => seen(event)
            }
      return ReviewImageScreen(h, {
        review: h.props.review,
        frame,
        sidePanel,
        labels: screenLabels,
        config: screenConfig,
        translate: screenTranslate,
        onEmit
      })
    }
  })
}

interface StubResponse {
  readonly ok: boolean
  readonly status: number
  readonly text: () => Promise<string>
  readonly json: () => Promise<unknown>
}

interface FetchRecord {
  readonly url: string
  readonly method: string | undefined
  readonly body: string | undefined
}

const jsonResponse = (body: unknown, status = 200): StubResponse => {
  const text = JSON.stringify(body)
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(text),
    json: () => Promise.resolve(body)
  }
}

const pendingResponse = () => {
  let complete: ((response: StubResponse) => void) | undefined
  const promise = new Promise<StubResponse>((resolve) => {
    complete = resolve
  })
  return {
    promise,
    resolve: (response: StubResponse) => {
      if (complete === undefined) throw new Error("Missing response resolver")
      complete(response)
    }
  }
}

const installFetch = (
  handler: (record: FetchRecord) => StubResponse | Promise<StubResponse>
): FetchRecord[] => {
  const calls: FetchRecord[] = []
  const fetchStub = (
    input: unknown,
    init?: { readonly method?: string; readonly body?: unknown }
  ): Promise<StubResponse> => {
    const record: FetchRecord = {
      url: String(input),
      method: init?.method,
      body: typeof init?.body === "string" ? init.body : undefined
    }
    calls.push(record)
    return Promise.resolve(handler(record))
  }
  vi.stubGlobal("fetch", fetchStub)
  return calls
}

const bodyOf = (record: FetchRecord | undefined): unknown => {
  if (record?.body === undefined) return undefined
  const parsed: unknown = JSON.parse(record.body)
  return parsed
}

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

const measuredHost = (rect: Html.Rect = rectAt(0, 0, 100, 100)) =>
  Layer.merge(
    TestHost.layer(),
    TestHtmlHost.layer({ measure: () => rect })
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

const widthButton = (width: number) =>
  HtmlLocator.role("button", {
    name: translate("editors.pixels", { width })
  })

const viewButton = (view: keyof ReviewImageLabels["views"]) =>
  HtmlLocator.role("button", { name: labels.views[view].label })

const drawButton = () =>
  HtmlLocator.role("button", { name: labels.toolbar.drawToggle })

const marksSwitch = () =>
  HtmlLocator.role("switch", { name: labels.toolbar.markTitle })

const draftCard = () => Locator.testId("image-draft-card")

const draftSaveButton = () =>
  Locator.inside(
    draftCard(),
    HtmlLocator.role("button", { name: labels.form.save })
  )

const draftNoteField = () =>
  Locator.inside(
    draftCard(),
    HtmlLocator.role("textbox", { name: labels.form.note })
  )

const draftCancelButton = () =>
  Locator.inside(
    draftCard(),
    HtmlLocator.role("button", { name: labels.form.cancel })
  )

const surfaceOn = (sideId: "a" | "b") =>
  Locator.inside(
    Locator.attr("data-side", sideId),
    Locator.className("review-desk-picture-mark-overlay-surface")
  )

const startDraft = (
  play: {
    readonly click: (target: Locator.Locator) => Effect.Effect<void, unknown>
    readonly fire: (
      target: Locator.Locator,
      event: string,
      payload?: unknown
    ) => Effect.Effect<void, unknown>
  },
  sideId: "a" | "b",
  from = 25,
  to = 75
) =>
  Effect.gen(function*() {
    yield* play.click(drawButton())
    const surface = surfaceOn(sideId)
    yield* play.fire(surface, "pointerdown", pointerAt(from, from))
    yield* play.fire(surface, "pointermove", pointerAt(to, to))
    yield* play.fire(surface, "pointerup", pointerAt(to, to))
  })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("ReviewImageScreen", () => {
  it.effect("recognizes translator functions and rejects other values", () =>
    Effect.sync(() => {
      expect(isReviewImageTranslate(translate)).toBe(true)
      expect(isReviewImageTranslate(() => "")).toBe(true)
      expect(isReviewImageTranslate(undefined)).toBe(false)
      expect(isReviewImageTranslate(null)).toBe(false)
      expect(isReviewImageTranslate(true)).toBe(false)
      expect(isReviewImageTranslate(false)).toBe(false)
      expect(isReviewImageTranslate(0)).toBe(false)
      expect(isReviewImageTranslate(1)).toBe(false)
      expect(isReviewImageTranslate("")).toBe(false)
      expect(isReviewImageTranslate("translate")).toBe(false)
      expect(isReviewImageTranslate({})).toBe(false)
      expect(isReviewImageTranslate([])).toBe(false)
    })
  )

  it.effect("renders the review frame, side panel and image viewer with custom labels", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")

      yield* play
        .expect(
          HtmlLocator.role("heading", { level: 1, name: review.title })
        )
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: frameLabels.back }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("tab", { name: sidePanelLabels.tabs.decision })
        )
        .toExist()
      yield* play.expect(Locator.text(review.question)).toExist()
      yield* play.expect(Locator.testId("image-viewer")).toHaveAttributes({
        class: "review-desk-review-image-viewer",
        "data-testid": "image-viewer"
      })
      yield* play
        .expect(HtmlLocator.role("group", { name: labels.toolbar.width }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: labels.toolbar.view }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: labels.toolbar.size }))
        .toExist()
      yield* play.expect(widthButton(640)).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(widthButton(960)).toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: translate("editors.fit") }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(Locator.testId("image-views")).toHaveAttribute(
        "data-view",
        "side"
      )
      yield* play.expect(Locator.testId("image-shot")).toHaveCount(2)
      yield* play
        .expect(HtmlLocator.role("button", { name: "Mark 1, After" }))
        .toExist()
      yield* play
        .expect(Locator.inside(list, Locator.tag("h2")))
        .toHaveText(labels.list.title)
      yield* play
        .expect(
          Locator.inside(
            list,
            HtmlLocator.role("button", { name: /Tighten spacing/ })
          )
        )
        .toExist()
      yield* play
        .expect(Locator.inside(list, Locator.text("Agent · After")))
        .toExist()
      yield* play
        .expect(Locator.inside(list, Locator.text("Tighten spacing")))
        .toExist()
      yield* play.expect(Locator.testId("image-width-warning")).toBeAbsent()
      yield* play.expect(draftCard()).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("changes width and view, warns about mismatched widths and selects marks", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")
      const warning = Locator.testId("image-width-warning")

      yield* play.click(widthButton(960))
      yield* play.expect(widthButton(960)).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(warning).toExist()
      yield* play.expect(Locator.text(labels.warnings.widthMismatch)).toExist()
      yield* play
        .expect(
          Locator.inside(
            warning,
            Locator.text("Before: specified 960, measured 948")
          )
        )
        .toExist()
      yield* play.expect(Locator.testId("image-shot")).toHaveCount(1)
      yield* play
        .expect(
          Locator.inside(
            Locator.testId("image-views"),
            Locator.text(labels.imageViews.missing)
          )
        )
        .toExist()

      yield* play.click(viewButton("difference"))
      yield* play.expect(Locator.testId("image-views")).toHaveAttribute(
        "data-view",
        "difference"
      )
      yield* play.expect(warning).toBeAbsent()
      yield* play.expect(Locator.text(labels.toolbar.marksHint)).toExist()
      yield* play.expect(drawButton()).toBeDisabled()
      yield* play.expect(marksSwitch()).toBeDisabled()

      yield* play.click(widthButton(640))
      yield* play.expect(warning).toBeAbsent()
      yield* play.expect(Locator.testId("image-comparison")).toExist()

      yield* play.click(viewButton("side"))
      yield* play.expect(Locator.testId("image-views")).toHaveAttribute(
        "data-view",
        "side"
      )
      yield* play.expect(Locator.testId("image-shot")).toHaveCount(2)
      yield* play.expect(Locator.text(labels.toolbar.marksHint)).toBeAbsent()
      yield* play.expect(drawButton()).toBeEnabled()
      yield* play.expect(marksSwitch()).toBeEnabled()

      const rowButton = Locator.inside(
        list,
        HtmlLocator.role("button", { name: /Tighten spacing/ })
      )
      const markButton = HtmlLocator.role("button", { name: "Mark 1, After" })
      yield* play.click(rowButton)
      yield* play.expect(markButton).toHaveAttribute("aria-current", "true")

      yield* play.click(widthButton(960))
      yield* play.click(widthButton(640))
      yield* play.expect(markButton).toHaveAttribute("aria-current", false)

      yield* play.click(marksSwitch())
      yield* play.expect(markButton).toBeAbsent()
      yield* play.expect(drawButton()).toBeDisabled()
      yield* play.click(marksSwitch())
      yield* play.expect(markButton).toExist()

      yield* play.click(drawButton())
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
      yield* play.click(viewButton("stack"))
      yield* play.expect(Locator.testId("image-views")).toHaveAttribute(
        "data-view",
        "stack"
      )
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("changes zoom and clears an open selection when the width changes", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const zoom = HtmlLocator.role("button", { name: "100%" })

      yield* play.click(zoom)
      yield* play.expect(zoom).toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(HtmlLocator.role("button", { name: "200%" }))
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("draws a draft, saves it, and refreshes retained marks", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const calls = installFetch((record) =>
        record.method === "POST" && record.url.endsWith("/markers")
          ? jsonResponse(savedMarker)
          : jsonResponse({}, 404)
      )
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")

      yield* startDraft(play, "b")
      yield* play.expect(draftCard()).toExist()
      yield* play
        .expect(Locator.inside(draftCard(), Locator.attr("data-slot", "card-title")))
        .toHaveText("After, 640 px")
      yield* play.expect(draftNoteField()).toBeFocused()
      yield* play.expect(draftSaveButton()).toBeDisabled()
      yield* play.expect(widthButton(640)).toBeDisabled()
      yield* play.expect(viewButton("stack")).toBeDisabled()
      yield* play.expect(marksSwitch()).toBeDisabled()
      yield* play
        .expect(Locator.attr("data-mark-draft"))
        .toHaveAttributes({
          "data-color": "blue",
          "data-shape": "rect"
        })

      yield* play.type(draftNoteField(), "Spacing")
      yield* play.expect(draftNoteField()).toHaveValue("Spacing")
      yield* play.expect(draftSaveButton()).toBeEnabled()
      yield* play.click(
        Locator.inside(
          draftCard(),
          HtmlLocator.role("button", { name: labels.form.colorNames.green })
        )
      )
      yield* play.click(
        Locator.inside(
          draftCard(),
          HtmlLocator.role("button", { name: labels.form.shapeNames.ellipse })
        )
      )
      yield* play
        .expect(Locator.attr("data-mark-draft"))
        .toHaveAttributes({
          "data-color": "green",
          "data-shape": "ellipse"
        })

      yield* play.click(draftSaveButton())
      yield* TestHost.settle
      yield* play.expect(draftCard()).toBeAbsent()
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "false")
      yield* play
        .expect(HtmlLocator.role("button", { name: "Mark 2, After" }))
        .toExist()
      yield* play
        .expect(
          Locator.inside(list, HtmlLocator.role("button", { name: /Spacing/ }))
        )
        .toExist()
      yield* play
        .expect(Locator.inside(list, Locator.text("You · After")))
        .toExist()

      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toBe("/api/reviews/review-1/markers")
      expect(calls[0]?.method).toBe("POST")
      expect(bodyOf(calls[0])).toMatchObject({
        kind: "before-after",
        author: "user",
        sideId: "b",
        width: 640,
        x: 0.25,
        y: 0.25,
        w: 0.5,
        h: 0.5,
        color: "green",
        shape: "ellipse",
        note: "Spacing"
      })

      play.root.setProps({
        review: { ...review, markers: [agentMarker, savedMarker] }
      })
      yield* TestHost.settle
      yield* play
        .expect(
          Locator.inside(list, HtmlLocator.role("button", { name: /Spacing/ }))
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            list,
            HtmlLocator.role("button", { name: /Tighten spacing/ })
          )
        )
        .toExist()

      play.root.setProps({
        review: { ...review, markers: [agentMarker] }
      })
      yield* TestHost.settle
      yield* play
        .expect(
          Locator.inside(list, HtmlLocator.role("button", { name: /Spacing/ }))
        )
        .toBeAbsent()
      yield* play
        .expect(
          Locator.inside(
            list,
            HtmlLocator.role("button", { name: /Tighten spacing/ })
          )
        )
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("reports an active draft only while a drawn rectangle has an open draft", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(
        makeHarness(review, { captureReportedDraft: true }),
        { review }
      )

      expect(play.root.emitted).toStrictEqual([])
      yield* play.click(drawButton())
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([])

      const surface = surfaceOn("b")
      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(75, 75))
      yield* play.fire(surface, "pointerup", pointerAt(75, 75))
      yield* play.expect(draftCard()).toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      yield* play.type(draftNoteField(), "Draft note")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      yield* play.click(draftCancelButton())
      yield* play.expect(draftCard()).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])

      yield* startDraft(play, "b")
      yield* play.expect(draftCard()).toExist()
      yield* play.focus(draftNoteField())
      yield* play.press("Escape")
      yield* play.expect(draftCard()).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false }),
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("forwards the reported draft through named event handlers", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(
        makeHarness(review, {
          captureReportedDraft: true,
          emit: "object"
        }),
        { review }
      )

      expect(play.root.emitted).toStrictEqual([])
      yield* startDraft(play, "b")
      yield* play.expect(draftCard()).toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      yield* play.focus(draftNoteField())
      yield* play.press("Escape")
      yield* play.expect(draftCard()).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("does not clear the reported draft on a failed save and clears it on a successful save", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      installFetch(() => jsonResponse({}, 500))
      const failedPlay = yield* HtmlPlay.make(
        makeHarness(review, { captureReportedDraft: true }),
        { review }
      )

      yield* startDraft(failedPlay, "b")
      yield* failedPlay.expect(draftCard()).toExist()
      yield* failedPlay.type(draftNoteField(), "Spacing")
      yield* failedPlay.click(draftSaveButton())
      yield* TestHost.settle
      yield* failedPlay.expect(draftCard()).toExist()
      yield* failedPlay.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
      expect(failedPlay.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.Seen({
          tag: "FailedImageMark",
          detail: "imageMarkFailed:RequestFailed"
        })
      ])

      installFetch((record) =>
        record.method === "POST" && record.url.endsWith("/markers")
          ? jsonResponse(savedMarker)
          : jsonResponse({}, 404)
      )
      const savedPlay = yield* HtmlPlay.make(
        makeHarness(review, { captureReportedDraft: true }),
        { review }
      )

      yield* startDraft(savedPlay, "b")
      yield* savedPlay.expect(draftCard()).toExist()
      yield* savedPlay.type(draftNoteField(), "Spacing")
      yield* savedPlay.click(draftSaveButton())
      yield* TestHost.settle
      yield* savedPlay.expect(draftCard()).toBeAbsent()
      yield* savedPlay.expect(drawButton()).toHaveAttribute("aria-pressed", "false")
      expect(savedPlay.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("cancels drawing with Escape and the form Cancel button", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(makeHarness(review), { review })

      yield* play.click(drawButton())
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
      yield* play.press("Escape", { composing: true })
      yield* play.expectIgnored()
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
      yield* play.press("Escape", { modal: true })
      yield* play.expectIgnored()
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
      yield* play.press("Escape")
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "false")

      yield* startDraft(play, "b")
      yield* play.expect(draftCard()).toExist()
      yield* play.expect(draftSaveButton()).toBeDisabled()
      yield* play.focus(draftNoteField())
      yield* play.press("Escape")
      yield* play.expect(draftCard()).toBeAbsent()
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "false")

      yield* startDraft(play, "a")
      yield* play.expect(draftCard()).toExist()
      yield* play.click(draftCancelButton())
      yield* play.expect(draftCard()).toBeAbsent()
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "false")
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("reports a failed save and keeps the draft open", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const calls = installFetch(() => jsonResponse({}, 500))
      const play = yield* HtmlPlay.make(makeHarness(review), { review })

      yield* startDraft(play, "b")
      yield* play.type(draftNoteField(), "Spacing")
      yield* play.click(draftSaveButton())
      yield* TestHost.settle

      expect(calls).toHaveLength(1)
      expect(calls[0]?.method).toBe("POST")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Seen({
          tag: "FailedImageMark",
          detail: "imageMarkFailed:RequestFailed"
        })
      ])
      yield* play.expect(draftCard()).toExist()
      yield* play.expect(draftNoteField()).toHaveValue("Spacing")
      yield* play.expect(draftSaveButton()).toBeEnabled()
      yield* play.expect(drawButton()).toHaveAttribute("aria-pressed", "true")
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("edits and deletes user marks and reports failures", () =>
    Effect.gen(function*() {
      const review = pairedReview([agentMarker, userMarker])
      const responses: StubResponse[] = []
      const calls = installFetch(() => {
        const next = responses.shift()
        return next ?? jsonResponse({}, 500)
      })
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")

      responses.push(jsonResponse({ ...userMarker, note: "Changed note" }))
      yield* play.click(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      )
      const editorNote = HtmlLocator.role("textbox", {
        name: "Text of mark 2"
      })
      yield* play.expect(editorNote).toHaveValue("Existing note")
      yield* play.type(editorNote, "Changed note")
      yield* play.click(
        Locator.inside(
          Locator.className("review-desk-picture-mark-list"),
          HtmlLocator.role("button", { name: labels.list.save })
        )
      )
      yield* TestHost.settle
      yield* play.expect(editorNote).toBeAbsent()
      expect(calls[0]?.url).toBe("/api/reviews/review-1/markers/user-2")
      expect(calls[0]?.method).toBe("PATCH")
      expect(bodyOf(calls[0])).toMatchObject({
        note: "Changed note",
        color: "purple",
        shape: "ellipse"
      })

      responses.push(jsonResponse({}, 500))
      yield* play.click(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      )
      yield* play.type(editorNote, "Second attempt")
      yield* play.click(
        Locator.inside(
          Locator.className("review-desk-picture-mark-list"),
          HtmlLocator.role("button", { name: labels.list.save })
        )
      )
      yield* TestHost.settle

      responses.push(jsonResponse({}, 500))
      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      yield* TestHost.settle
      yield* play
        .expect(
          Locator.inside(
            list,
            HtmlLocator.role("button", { name: /Existing note/ })
          )
        )
        .toExist()

      responses.push(jsonResponse(userMarker))
      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      yield* TestHost.settle
      yield* play.expect(editorNote).toBeAbsent()
      yield* play
        .expect(
          Locator.inside(
            list,
            HtmlLocator.role("button", { name: /Existing note/ })
          )
        )
        .toBeAbsent()
      yield* play.expect(Locator.inside(list, Locator.text(agentMarker.note))).toExist()
      yield* play.expect(Locator.text(labels.list.empty)).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: "Delete mark 2" })).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Seen({
          tag: "FailedImageMark",
          detail: "markFailed:RequestFailed"
        }),
        HarnessEvents.Seen({
          tag: "FailedImageMark",
          detail: "deleteFailed:RequestFailed"
        })
      ])
      expect(calls).toHaveLength(4)
      expect(calls[1]?.method).toBe("PATCH")
      expect(calls[2]?.method).toBe("DELETE")
      expect(calls[3]?.method).toBe("DELETE")
      expect(calls[3]?.url).toBe("/api/reviews/review-1/markers/user-2")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("uses the configured initial layout, zoom and read-only mark state", () =>
    Effect.gen(function*() {
      const marker: Marker = { ...userMarker, sideId: "a" }
      const review = singleReview([marker], "waiting-agent")
      const customConfig: ReviewImageConfig = {
        ...config,
        layout: "fade",
        zoom: 200,
        zooms: [100, 200],
        opacityPct: 25
      }
      const play = yield* HtmlPlay.make(
        makeHarness(review, { config: customConfig }),
        { review }
      )
      const list = Locator.className("review-desk-picture-mark-list")

      yield* play.expect(Locator.testId("image-views")).toHaveAttribute(
        "data-view",
        "side"
      )
      yield* play
        .expect(HtmlLocator.role("group", { name: labels.toolbar.view }))
        .toBeAbsent()
      yield* play
        .expect(HtmlLocator.role("button", { name: "200%" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(drawButton()).toBeDisabled()
      yield* play.expect(marksSwitch()).toBeEnabled()
      yield* play
        .expect(
          Locator.inside(list, Locator.text("You · Before"))
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(list, HtmlLocator.role("button", { name: /Existing note/ }))
        )
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: "Edit mark 2" }))
        .toBeAbsent()
      yield* play
        .expect(HtmlLocator.role("button", { name: "Delete mark 2" }))
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("switches to the mobile toolbar with the configured media query", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      yield* TestMediaQueries.set(config.mobileQuery, true)
      const play = yield* HtmlPlay.make(makeHarness(review), { review })

      yield* play
        .expect(Locator.className("review-desk-mobile-image-toolbar"))
        .toExist()
      yield* play
        .expect(Locator.className("review-desk-image-toolbar"))
        .toBeAbsent()
      yield* TestMediaQueries.set(config.mobileQuery, false)
      yield* TestHost.settle
      yield* play
        .expect(Locator.className("review-desk-mobile-image-toolbar"))
        .toBeAbsent()
      yield* play
        .expect(Locator.className("review-desk-image-toolbar"))
        .toExist()
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestMediaQueries.layer))
    ))

  it.effect("forwards frame and side panel events through callback and object handlers", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const expected = [
        HarnessEvents.Seen({ tag: "RequestedBack", detail: "" }),
        HarnessEvents.Seen({ tag: "SelectedTab", detail: "facts" })
      ]

      const callbackPlay = yield* HtmlPlay.make(makeHarness(review), { review })
      yield* callbackPlay.click(
        HtmlLocator.role("button", { name: frameLabels.back })
      )
      yield* callbackPlay.click(
        HtmlLocator.role("tab", { name: sidePanelLabels.tabs.facts })
      )
      expect(callbackPlay.root.emitted).toStrictEqual(expected)

      const objectPlay = yield* HtmlPlay.make(
        makeHarness(review, { emit: "object" }),
        { review }
      )
      yield* objectPlay.click(
        HtmlLocator.role("button", { name: frameLabels.back })
      )
      yield* objectPlay.click(
        HtmlLocator.role("tab", { name: sidePanelLabels.tabs.facts })
      )
      expect(objectPlay.root.emitted).toStrictEqual(expected)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports the open mark editor as an active draft until cancelled", () =>
    Effect.gen(function*() {
      const review = pairedReview([agentMarker, userMarker])
      const play = yield* HtmlPlay.make(
        makeHarness(review, { captureReportedDraft: true }),
        { review }
      )
      const editorNote = HtmlLocator.role("textbox", {
        name: "Text of mark 2"
      })

      expect(play.root.emitted).toStrictEqual([])
      yield* play.click(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      )
      yield* play.expect(editorNote).toHaveValue("Existing note")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      yield* play.type(editorNote, "Changed note")
      yield* play.expect(editorNote).toHaveValue("Changed note")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      yield* play.click(
        Locator.inside(
          Locator.className("review-desk-picture-mark-list"),
          HtmlLocator.role("button", { name: labels.list.cancel })
        )
      )
      yield* play.expect(editorNote).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports an inactive draft when another review replaces an active drawing draft", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(
        makeHarness(review, { captureReportedDraft: true }),
        { review }
      )

      yield* startDraft(play, "b")
      yield* play.expect(draftCard()).toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      const otherReview = otherPairedReview()
      play.root.setProps({ review: otherReview })
      yield* TestHost.settle
      yield* play
        .expect(
          HtmlLocator.role("heading", { level: 1, name: otherReview.title })
        )
        .toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("reports an inactive draft when a new round replaces an active drawing draft", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const play = yield* HtmlPlay.make(
        makeHarness(review, { captureReportedDraft: true }),
        { review }
      )

      yield* startDraft(play, "b")
      yield* play.expect(draftCard()).toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true })
      ])

      const nextRound: ImageReview = {
        ...review,
        title: "Round two layout",
        rounds: [
          {
            n: 1,
            at: "2026-01-02T00:00:00.000Z",
            summary: "First round"
          }
        ]
      }
      play.root.setProps({ review: nextRound })
      yield* TestHost.settle
      yield* play
        .expect(
          HtmlLocator.role("heading", { level: 1, name: nextRound.title })
        )
        .toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.ReportedDraft({ active: true }),
        HarnessEvents.ReportedDraft({ active: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("keeps a deleted mark removed when only the review status changes", () =>
    Effect.gen(function*() {
      const review = pairedReview([agentMarker, userMarker])
      const calls = installFetch((record) =>
        record.method === "DELETE" && record.url.endsWith("/markers/user-2")
          ? jsonResponse(userMarker)
          : jsonResponse({}, 404)
      )
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")

      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      yield* TestHost.settle
      expect(calls).toHaveLength(1)
      yield* play
        .expect(Locator.inside(list, Locator.text(userMarker.note)))
        .toBeAbsent()

      play.root.setProps({
        review: { ...review, status: "decided" }
      })
      yield* TestHost.settle
      yield* play
        .expect(Locator.inside(list, Locator.text(userMarker.note)))
        .toBeAbsent()
      yield* play
        .expect(Locator.inside(list, Locator.text(agentMarker.note)))
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("delivers a pending delete failure after another review opens without changing its state", () =>
    Effect.gen(function*() {
      const review = pairedReview([agentMarker, userMarker])
      const pending = pendingResponse()
      const calls = installFetch((record) =>
        record.method === "DELETE" && record.url.endsWith("/markers/user-2")
          ? pending.promise
          : jsonResponse({}, 404)
      )
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")

      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toBe("/api/reviews/review-1/markers/user-2")
      expect(calls[0]?.method).toBe("DELETE")
      const secondReview = otherPairedReview([agentMarker, savedMarker])
      play.root.setProps({ review: secondReview })
      yield* TestHost.settle
      yield* play
        .expect(
          HtmlLocator.role("heading", { level: 1, name: secondReview.title })
        )
        .toExist()
      yield* play
        .expect(Locator.inside(list, Locator.text(savedMarker.note)))
        .toExist()

      pending.resolve(jsonResponse({}, 500))
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Seen({
          tag: "FailedImageMark",
          detail: "deleteFailed:RequestFailed"
        })
      ])
      yield* play
        .expect(Locator.inside(list, Locator.text(savedMarker.note)))
        .toExist()
      yield* play.expect(draftCard()).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("delivers a pending save failure after another review opens without changing its state", () =>
    Effect.gen(function*() {
      const review = pairedReview()
      const pending = pendingResponse()
      const calls = installFetch((record) =>
        record.method === "POST" && record.url.endsWith("/markers")
          ? pending.promise
          : jsonResponse({}, 404)
      )
      const play = yield* HtmlPlay.make(makeHarness(review), { review })

      yield* startDraft(play, "b")
      yield* play.type(draftNoteField(), "Spacing")
      yield* play.click(draftSaveButton())
      expect(calls).toHaveLength(1)
      expect(calls[0]?.url).toBe("/api/reviews/review-1/markers")
      expect(calls[0]?.method).toBe("POST")

      const secondReview = otherPairedReview([agentMarker, savedMarker])
      play.root.setProps({ review: secondReview })
      yield* TestHost.settle
      yield* play
        .expect(
          HtmlLocator.role("heading", { level: 1, name: secondReview.title })
        )
        .toExist()
      yield* startDraft(play, "b")
      yield* play.type(draftNoteField(), "Second draft")
      yield* play.expect(draftNoteField()).toHaveValue("Second draft")

      pending.resolve(jsonResponse({}, 500))
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Seen({
          tag: "FailedImageMark",
          detail: "imageMarkFailed:RequestFailed"
        })
      ])
      yield* play.expect(draftCard()).toExist()
      yield* play.expect(draftNoteField()).toHaveValue("Second draft")
      yield* play
        .expect(
          Locator.inside(
            Locator.className("review-desk-picture-mark-list"),
            Locator.text(savedMarker.note)
          )
        )
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("ignores successful save and delete answers after the review changes", () =>
    Effect.gen(function*() {
      const review = pairedReview([agentMarker, userMarker])
      const deletion = pendingResponse()
      const creation = pendingResponse()
      const calls = installFetch((record) => {
        if (record.method === "DELETE") return deletion.promise
        if (record.method === "POST") return creation.promise
        return jsonResponse({}, 404)
      })
      const play = yield* HtmlPlay.make(makeHarness(review), { review })
      const list = Locator.className("review-desk-picture-mark-list")
      yield* play.click(HtmlLocator.role("button", { name: "Delete mark 2" }))
      yield* startDraft(play, "b")
      yield* play.type(draftNoteField(), savedMarker.note)
      yield* play.click(draftSaveButton())
      expect(calls.map((record) => record.method)).toStrictEqual(["DELETE", "POST"])

      const next = otherPairedReview([agentMarker, userMarker])
      play.root.setProps({ review: next })
      yield* TestHost.settle
      yield* play.expect(HtmlLocator.role("heading", { name: next.title })).toExist()
      yield* startDraft(play, "b")
      yield* play.type(draftNoteField(), "Second draft")
      deletion.resolve(jsonResponse(userMarker))
      creation.resolve(jsonResponse(savedMarker))
      yield* TestHost.settle
      yield* play.expect(Locator.inside(list, Locator.text(userMarker.note))).toExist()
      yield* play.expect(Locator.inside(list, Locator.text(savedMarker.note))).toBeAbsent()
      yield* play.expect(draftNoteField()).toHaveValue("Second draft")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))
})
