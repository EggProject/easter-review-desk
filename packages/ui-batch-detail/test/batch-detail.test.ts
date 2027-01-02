import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestGlobalEvents,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import {
  BatchDetail,
  BatchDetailEdit,
  BatchDetailEvents,
  BatchDetailLabels,
  BatchDetailMark,
  BatchDetailNote
} from "../src/batch-detail.ts"

const labels: BatchDetailLabels = {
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
}

const hungarianLabels: BatchDetailLabels = {
  ok: "Rendben",
  change: "Változtatás kérése",
  needsChange: "Változtatás kell",
  markNote: "Mit látsz itt?",
  drawHint: "Rajzolj egy téglalapot a képre.",
  comment: {
    title: "Megjegyzés az egész képhez",
    hint: "Nem egy kerethez tartozik. Mentéskor a kép „Változtatás kell” jelzést kap.",
    save: "Megjegyzés mentése",
    cancel: "Mégse"
  },
  markList: {
    title: "Jelölések",
    empty: "Ehhez a képhez nincs jelölés",
    agent: "Ügynök",
    user: "Te",
    edit: "Szerkesztés",
    delete: "Törlés",
    color: "Jelölés színe",
    colorNames: {
      red: "Piros",
      blue: "Kék",
      green: "Zöld",
      yellow: "Sárga",
      purple: "Lila"
    },
    shape: "Jelölés alakja",
    shapeNames: {
      rect: "Téglalap",
      ellipse: "Kör"
    },
    save: "Mentés",
    cancel: "Mégse"
  },
  question: {
    clearComment: "Törlöd a kép megjegyzését?",
    clearHint:
      "A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.",
    cancel: "Mégse",
    confirm: "Törlöm"
  }
}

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

const home = makeFrame("frame-home", "Home", 390)

const agentMark: Marker = {
  id: "mark-agent",
  n: 1,
  author: "agent",
  color: "red",
  shape: "rect",
  x: 0.1,
  y: 0.2,
  w: 0.3,
  h: 0.2,
  note: "Contrast",
  frameId: "frame-home"
}

const userMark: Marker = {
  id: "mark-user",
  n: 2,
  author: "user",
  color: "purple",
  shape: "ellipse",
  x: 0.5,
  y: 0.5,
  w: 0.2,
  h: 0.3,
  note: "Spacing",
  frameId: "frame-home"
}

interface ReviewInput {
  readonly markers?: ReadonlyArray<Marker> | undefined
  readonly status?: BatchReview["status"] | undefined
}

const makeReview = (
  frames: ReadonlyArray<Frame>,
  input: ReviewInput = {}
): BatchReview => {
  const first = frames[0]
  if (first === undefined) {
    throw new Error("The batch review needs a frame")
  }
  const allFrames: [Frame, ...Frame[]] = [first]
  for (const frame of frames.slice(1)) {
    allFrames.push(frame)
  }
  return {
    id: "review-batch",
    kind: "batch",
    title: "Batch review",
    question: "Check every page",
    issueKey: "#135",
    sessionId: "session-135",
    page: "batch",
    tags: [],
    status: input.status ?? "waiting-user",
    createdAt: "2026-01-01T00:00:00.000Z",
    rounds: [],
    options: [],
    markers: input.markers === undefined ? [] : [...input.markers],
    comments: [],
    frames: allFrames
  }
}

const acceptedFrame = (frame: Frame): Frame => ({
  id: frame.id,
  page: frame.page,
  shot: frame.shot,
  verdict: "ok"
})

const accepted = (
  review: BatchReview,
  frame: Frame
): { readonly review: BatchReview; readonly frame: Frame } => {
  const saved = acceptedFrame(frame)
  const mapped = review.frames.map((item) =>
    item.id === frame.id ? saved : item
  )
  const first = mapped[0]
  if (first === undefined) {
    throw new Error("The batch review needs a frame")
  }
  const frames: [Frame, ...Frame[]] = [first, ...mapped.slice(1)]
  return {
    frame: saved,
    review: {
      ...review,
      frames,
      markers: review.markers.filter(
        (marker) => marker.frameId !== frame.id || marker.author !== "user"
      )
    }
  }
}

const HarnessProps = Schema.Struct({
  review: Batch,
  frame: Frame,
  labels: BatchDetailLabels,
  acceptKey: Schema.String,
  editKey: Schema.String,
  cancelKey: Schema.String,
  initialMark: Schema.optional(BatchDetailMark),
  initialEdit: Schema.optional(BatchDetailEdit),
  initialNote: Schema.optional(BatchDetailNote),
  pending: Schema.optional(Schema.Boolean)
})

const HarnessModel = Schema.Struct({
  mark: Schema.NullOr(BatchDetailMark),
  edit: Schema.NullOr(BatchDetailEdit),
  note: Schema.NullOr(BatchDetailNote)
})

const Harness = Html.component({
  name: "BatchDetailHarness",
  props: HarnessProps,
  model: HarnessModel,
  message: BatchDetailEvents,
  events: BatchDetailEvents
}).make({
  init: ($) => ({
    mark: $.props.initialMark ?? null,
    edit: $.props.initialEdit ?? null,
    note: $.props.initialNote ?? null
  }),
  update: ($, message) => {
    switch (message._tag) {
      case "ChangedMark":
        return $.evolve({ mark: message.mark }).emit(message)
      case "ChangedEdit":
        return $.evolve({ edit: message.edit }).emit(message)
      case "ChangedNote":
        return $.evolve({ note: message.note }).emit(message)
      default:
        return $.emit(message)
    }
  },
  view: (h, model) =>
    BatchDetail(h, {
      review: h.props.review,
      frame: h.props.frame,
      mark: model.mark,
      edit: model.edit,
      note: model.note,
      pending: h.props.pending === true,
      acceptKey: h.props.acceptKey,
      editKey: h.props.editKey,
      cancelKey: h.props.cancelKey,
      labels: h.props.labels,
      formatWidth: (width) => String(width) + " px",
      formatFrameLabel: (page, width) =>
        page + ", " + String(width) + " px",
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
      onEmit: (event) => event
    })
})

interface DetailInput {
  readonly labels?: BatchDetailLabels | undefined
  readonly acceptKey?: string | undefined
  readonly editKey?: string | undefined
  readonly cancelKey?: string | undefined
  readonly initialMark?: BatchDetailMark | undefined
  readonly initialEdit?: BatchDetailEdit | undefined
  readonly initialNote?: BatchDetailNote | undefined
  readonly pending?: boolean | undefined
}

const detailProps = (
  review: BatchReview,
  frame: Frame,
  input: DetailInput = {}
) => ({
  review,
  frame,
  labels: input.labels ?? labels,
  acceptKey: input.acceptKey ?? "a",
  editKey: input.editKey ?? "x",
  cancelKey: input.cancelKey ?? "Escape",
  ...(input.initialMark === undefined
    ? {}
    : { initialMark: input.initialMark }),
  ...(input.initialEdit === undefined
    ? {}
    : { initialEdit: input.initialEdit }),
  ...(input.initialNote === undefined
    ? {}
    : { initialNote: input.initialNote }),
  ...(input.pending === undefined ? {} : { pending: input.pending })
})

const startMark: BatchDetailMark = {
  frameId: "frame-home",
  note: "",
  rect: null,
  pen: { color: defaultMarkColor, shape: "rect" }
}

const drawnRect = { x: 0.25, y: 0.5, w: 0.5, h: 0.5 }

const pictureImage = Locator.and(
  Locator.tag("img"),
  Locator.attr("alt", "Home, 390 px")
)
const okButton = HtmlLocator.role("button", { name: /^OK/ })
const changeButton = HtmlLocator.role("button", {
  name: /^Request a change/
})
const commentTextbox = HtmlLocator.role("textbox", {
  name: labels.comment.title
})
const markTextbox = HtmlLocator.role("textbox", { name: labels.markNote })
const commentSave = HtmlLocator.role("button", {
  name: labels.comment.save
})
const markSave = HtmlLocator.role("button", { name: labels.markList.save })
const dialogRole = (name: string) =>
  HtmlLocator.role("alertdialog", { name })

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

const surface = Locator.className(
  "review-desk-picture-mark-overlay-surface"
)

interface PressDetails {
  readonly ctrl?: boolean | undefined
  readonly meta?: boolean | undefined
  readonly alt?: boolean | undefined
  readonly repeat?: boolean | undefined
  readonly editable?: boolean | undefined
  readonly modal?: boolean | undefined
  readonly defaultPrevented?: boolean | undefined
}

const pressKey = (key: string, details: PressDetails = {}) =>
  Effect.gen(function*() {
    const payload = {
      key,
      ctrl: details.ctrl ?? false,
      meta: details.meta ?? false,
      alt: details.alt ?? false,
      repeat: details.repeat ?? false,
      editable: details.editable ?? false,
      modal: details.modal ?? false
    }
    yield* TestGlobalEvents.fire("document", "keydown", {
      ...payload,
      defaultPrevented: details.defaultPrevented ?? false
    })
    yield* TestHost.settle
  })

const keyEvents = () =>
  Layer.merge(TestHost.layer(), TestGlobalEvents.layer)

const dialogMount = () =>
  Effect.gen(function*() {
    const testHost = yield* TestHost.TestHost
    return testHost.host
      .mounts()
      .find((entry) => entry.mount.name === "TrackDialog")
  })

describe("BatchDetail", () => {
  it.effect("renders the frame detail with heading, verdict, picture, comment and loading lock", () =>
    Effect.gen(function*() {
      const frame = makeFrame("frame-home", "Home", 390, {
        verdict: "change",
        note: "Tighten spacing"
      })
      const review = makeReview([frame])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, frame)
      )
      const root = Locator.and(
        Locator.className("review-desk-batch-detail"),
        Locator.attr("data-frame-id", "frame-home")
      )
      const header = Locator.className("review-desk-batch-detail-header")
      const heading = Locator.and(
        Locator.tag("h2"),
        Locator.className("review-desk-batch-detail-heading")
      )
      const badge = Locator.inside(
        header,
        Locator.attr("data-slot", "badge")
      )

      yield* play.expect(root).toExist()
      yield* play.expect(heading).toHaveText("Home · 390 px")
      yield* play.expect(badge).toHaveText(labels.needsChange)
      yield* play.expect(badge).toHaveAttribute("data-variant", "secondary")
      yield* play.expect(pictureImage).toExist()
      yield* play.expect(Locator.className("review-desk-frame-picture"))
        .toExist()
      yield* play.expect(Locator.className("review-desk-picture-mark-list"))
        .toExist()
      yield* play
        .expect(Locator.className("review-desk-batch-detail-fields"))
        .toExist()
      yield* play.expect(Locator.tag("fieldset")).toExist()
      yield* play.expect(okButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play
        .expect(Locator.inside(okButton, Locator.attr("data-slot", "kbd")))
        .toHaveText("A")
      yield* play
        .expect(
          Locator.inside(changeButton, Locator.attr("data-slot", "kbd"))
        )
        .toHaveText("X")
      yield* play
        .expect(
          Locator.inside(
            okButton,
            Locator.and(
              Locator.tag("svg"),
              Locator.className("lucide"),
              Locator.className("lucide-check")
            )
          )
        )
        .toHaveAttribute("data-icon", "inline-start")
      yield* play
        .expect(
          Locator.inside(
            changeButton,
            Locator.and(
              Locator.tag("svg"),
              Locator.className("lucide"),
              Locator.className("lucide-pencil")
            )
          )
        )
        .toHaveAttribute("data-icon", "inline-start")
      yield* play.expect(commentTextbox).toHaveValue("Tighten spacing")
      yield* play.expect(commentTextbox).toBeEnabled()
      yield* play.expect(commentSave).toBeDisabled()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: labels.comment.cancel })
        )
        .toBeAbsent()

      yield* play.fire(pictureImage, "load")
      yield* play.expect(okButton).toBeEnabled()
      yield* play.expect(changeButton).toBeEnabled()

      play.root.setProps({
        ...detailProps(review, frame),
        pending: true
      })
      yield* play.expect(Locator.tag("fieldset")).toHaveAttribute("disabled")
      yield* play.expect(okButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(commentTextbox).toBeDisabled()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("settles the picture on error and shows the saved comment outside waiting", () =>
    Effect.gen(function*() {
      const frame = makeFrame("frame-home", "Home", 390, {
        verdict: "change",
        note: "Tighten spacing"
      })
      const waiting = makeReview([frame], { markers: [userMark] })
      const loadingPlay = yield* HtmlPlay.make(
        Harness,
        detailProps(waiting, frame)
      )
      yield* loadingPlay.expect(okButton).toBeDisabled()
      yield* loadingPlay.fire(pictureImage, "error")
      yield* loadingPlay.expect(okButton).toBeEnabled()
      expect(loadingPlay.root.emitted).toStrictEqual([])

      const closed = makeReview([frame], {
        markers: [userMark],
        status: "waiting-agent"
      })
      const play = yield* HtmlPlay.make(Harness, detailProps(closed, frame))

      yield* play.expect(okButton).toBeAbsent()
      yield* play.expect(changeButton).toBeAbsent()
      yield* play
        .expect(Locator.className("review-desk-frame-picture-actions"))
        .toBeAbsent()
      yield* play
        .expect(Locator.className("review-desk-frame-comment-saved"))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: labels.comment.title,
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(Locator.className("review-desk-frame-comment-text"))
        .toHaveText("Tighten spacing")
      yield* play
        .expect(HtmlLocator.role("textbox"))
        .toBeAbsent()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: "Delete mark 2" })
        )
        .toBeAbsent()
      yield* play
        .expect(Locator.className("review-desk-picture-mark-list"))
        .toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("accepts a frame directly and advances when the saved frame arrives", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      yield* play.click(okButton)
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])

      play.root.setProps({ ...detailProps(review, home), pending: true })
      const saved = accepted(review, home)
      play.root.setProps({
        ...detailProps(saved.review, saved.frame),
        pending: true
      })
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" }),
        BatchDetailEvents.RequestedAdvance({ frameId: "frame-home" })
      ])

      play.root.setProps({
        ...detailProps(saved.review, saved.frame),
        pending: false
      })
      yield* TestHost.settle
      expect(play.root.emitted).toHaveLength(2)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("resets the accept state when a direct accept fails and allows a retry", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      yield* play.click(okButton)
      play.root.setProps({ ...detailProps(review, home), pending: true })
      play.root.setProps({ ...detailProps(review, home), pending: false })
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])
      yield* play.click(okButton)
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" }),
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("asks before accepting a commented and marked image and focuses the detail after cancel", () =>
    Effect.gen(function*() {
      const frame = makeFrame("frame-home", "Home", 390, {
        note: "Check header"
      })
      const review = makeReview([frame], {
        markers: [agentMark, userMark]
      })
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, frame)
      )
      const question = "Delete the comment and 1 mark on this image?"
      const dialog = dialogRole(question)
      const dialogCancel = Locator.inside(
        dialog,
        HtmlLocator.role("button", { name: labels.question.cancel })
      )
      const dialogConfirm = Locator.inside(
        dialog,
        HtmlLocator.role("button", { name: labels.question.confirm })
      )

      yield* play.fire(pictureImage, "load")
      yield* play.click(okButton)
      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveText(
        [
          question,
          labels.question.clearHint,
          labels.question.cancel,
          labels.question.confirm
        ].join("")
      )
      yield* play.expect(dialogCancel).toExist()
      yield* play.expect(dialogConfirm).toExist()
      expect(play.root.emitted).toStrictEqual([])

      const mount = yield* dialogMount()
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("BatchDetail: the alert dialog did not start its mount")
        )
      }
      mount.answer({ _tag: "ShowedPortal" })
      yield* TestHost.settle
      mount.answer({ _tag: "FinishedTransition", open: true })
      yield* TestHost.settle
      yield* play.click(dialogCancel)
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])
      mount.answer({ _tag: "FinishedTransition", open: false })
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedFocusDetail()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the marks question open on failure and advances after a successful close", () =>
    Effect.gen(function*() {
      const review = makeReview([home], { markers: [userMark] })
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      const question = "Delete 1 mark on this image?"
      const dialog = dialogRole(question)
      const dialogConfirm = Locator.inside(
        dialog,
        HtmlLocator.role("button", { name: labels.question.confirm })
      )

      yield* play.fire(pictureImage, "load")
      yield* play.click(okButton)
      yield* play.expect(dialog).toExist()
      const mount = yield* dialogMount()
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("BatchDetail: the alert dialog did not start its mount")
        )
      }
      mount.answer({ _tag: "ShowedPortal" })
      yield* TestHost.settle
      mount.answer({ _tag: "FinishedTransition", open: true })
      yield* TestHost.settle

      yield* play.click(dialogConfirm)
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])

      play.root.setProps({ ...detailProps(review, home), pending: true })
      yield* play.expect(dialogConfirm).toBeDisabled()
      play.root.setProps({ ...detailProps(review, home), pending: false })
      yield* play.expect(dialog).toExist()
      yield* play.expect(dialogConfirm).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])
      yield* play.click(dialogConfirm)
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" }),
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])

      const saved = accepted(review, home)
      play.root.setProps({
        ...detailProps(saved.review, saved.frame),
        pending: false
      })
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toHaveLength(2)
      mount.answer({ _tag: "FinishedTransition", open: false })
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" }),
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" }),
        BatchDetailEvents.RequestedAdvance({ frameId: "frame-home" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("accepts a commented image after confirming and advances after the close transition", () =>
    Effect.gen(function*() {
      const frame = makeFrame("frame-home", "Home", 390, {
        note: "Check header"
      })
      const review = makeReview([frame])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, frame)
      )
      const dialog = dialogRole(labels.question.clearComment)
      const dialogConfirm = Locator.inside(
        dialog,
        HtmlLocator.role("button", { name: labels.question.confirm })
      )

      yield* play.fire(pictureImage, "load")
      yield* play.click(okButton)
      yield* play.expect(dialog).toExist()
      const mount = yield* dialogMount()
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("BatchDetail: the alert dialog did not start its mount")
        )
      }
      mount.answer({ _tag: "ShowedPortal" })
      yield* TestHost.settle
      mount.answer({ _tag: "FinishedTransition", open: true })
      yield* TestHost.settle
      yield* play.click(dialogConfirm)

      const saved = accepted(review, frame)
      play.root.setProps({
        ...detailProps(saved.review, saved.frame, {
          pending: true
        })
      })
      play.root.setProps({
        ...detailProps(saved.review, saved.frame, {
          pending: false
        })
      })
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])
      mount.answer({ _tag: "FinishedTransition", open: false })
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" }),
        BatchDetailEvents.RequestedAdvance({ frameId: "frame-home" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the mark form with the button and edit key, draws, edits the pen and note, saves and cancels", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      const colorName = labels.markList.colorNames[defaultMarkColor]

      const markForm = Locator.className(
        "review-desk-picture-mark-form"
      )
      const markHint = Locator.inside(
        markForm,
        Locator.attr("data-slot", "field-description")
      )

      yield* play.fire(pictureImage, "load")
      yield* play.click(changeButton)
      yield* play.expect(markTextbox).toBeFocused()
      yield* play.expect(markTextbox).toHaveValue("")
      yield* play.expect(markHint).toHaveText(labels.drawHint)
      yield* play.expect(markSave).toBeDisabled()
      yield* play
        .expect(HtmlLocator.role("group", { name: labels.markList.color }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: labels.markList.shape }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: colorName }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: labels.markList.shapeNames.rect
          })
        )
        .toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(HtmlLocator.role("button", { name: labels.markList.cancel }))
        .toBeEnabled()

      yield* play.fire(surface, "pointerdown", pointerAt(25, 50))
      yield* play.fire(surface, "pointermove", pointerAt(50, 75))
      yield* play.fire(surface, "pointerup", pointerAt(75, 100))
      yield* play.expect(markTextbox).toBeFocused()
      yield* play.expect(markHint).toBeAbsent()
      yield* play.expect(markSave).toBeDisabled()

      yield* play.type(markTextbox, "Align button")
      yield* play.expect(markSave).toBeEnabled()
      yield* play.click(
        HtmlLocator.role("button", {
          name: labels.markList.colorNames.green
        })
      )
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: labels.markList.colorNames.green
          })
        )
        .toHaveAttribute("aria-pressed", "true")
      yield* play.click(
        HtmlLocator.role("button", {
          name: labels.markList.shapeNames.ellipse
        })
      )
      yield* play.click(markSave)
      yield* play.click(
        HtmlLocator.role("button", { name: labels.markList.cancel })
      )
      yield* play.expect(markTextbox).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.ChangedMark({ mark: startMark }),
        BatchDetailEvents.ChangedMark({
          mark: { ...startMark, rect: drawnRect }
        }),
        BatchDetailEvents.ChangedMark({
          mark: { ...startMark, rect: drawnRect, note: "Align button" }
        }),
        BatchDetailEvents.ChangedMark({
          mark: {
            ...startMark,
            rect: drawnRect,
            note: "Align button",
            pen: { color: "green", shape: "rect" }
          }
        }),
        BatchDetailEvents.ChangedMark({
          mark: {
            ...startMark,
            rect: drawnRect,
            note: "Align button",
            pen: { color: "green", shape: "ellipse" }
          }
        }),
        BatchDetailEvents.RequestedSaveMark({
          frameId: "frame-home",
          note: "Align button",
          rect: drawnRect,
          pen: { color: "green", shape: "ellipse" }
        }),
        BatchDetailEvents.ChangedMark({ mark: null }),
        BatchDetailEvents.RequestedFocusDetail()
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("submits a note, cancels it with focus and keeps a dismissed whitespace-only edit visible", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      const cancelComment = HtmlLocator.role("button", {
        name: labels.comment.cancel
      })

      yield* play.fire(pictureImage, "load")
      yield* play.expect(commentSave).toBeDisabled()
      yield* play.expect(cancelComment).toBeAbsent()
      yield* play.type(commentTextbox, "Typography")
      yield* play.expect(commentTextbox).toHaveValue("Typography")
      yield* play.expect(commentSave).toBeEnabled()
      yield* play.expect(cancelComment).toBeEnabled()
      yield* play.click(commentSave)
      yield* play.click(cancelComment)
      yield* play.expect(commentTextbox).toHaveValue("")
      yield* play.expect(cancelComment).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.ChangedNote({
          note: { frameId: "frame-home", text: "Typography" }
        }),
        BatchDetailEvents.RequestedSaveNote({
          frameId: "frame-home",
          note: "Typography"
        }),
        BatchDetailEvents.ChangedNote({ note: null }),
        BatchDetailEvents.RequestedFocusDetail()
      ])

      const savedFrame = makeFrame("frame-home", "Home", 390, {
        note: "Existing comment"
      })
      const savedReview = makeReview([savedFrame])
      const spaced = yield* HtmlPlay.make(
        Harness,
        detailProps(savedReview, savedFrame)
      )
      yield* spaced.type(commentTextbox, "Existing comment ")
      yield* spaced
        .expect(commentTextbox)
        .toHaveValue("Existing comment ")
      yield* spaced.expect(commentSave).toBeDisabled()
      yield* spaced.expect(cancelComment).toBeAbsent()
      expect(spaced.root.emitted).toStrictEqual([
        BatchDetailEvents.ChangedNote({ note: null })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("edits and deletes a user mark through the shared mark list", () =>
    Effect.gen(function*() {
      const review = makeReview([home], {
        markers: [agentMark, userMark]
      })
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      const editorNote = HtmlLocator.role("textbox", {
        name: "Text of mark 2"
      })

      yield* play.fire(pictureImage, "load")
      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      yield* play.click(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      )
      yield* play.expect(editorNote).toHaveValue("Spacing")
      yield* play.expect(editorNote).toBeFocused()
      yield* play.type(editorNote, "Spacing and rhythm")
      yield* play.click(markSave)
      yield* play.click(
        HtmlLocator.role("button", { name: labels.markList.cancel })
      )
      yield* play.expect(editorNote).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedDeleteMark({
          reviewId: "review-batch",
          frameId: "frame-home",
          markerId: "mark-user"
        }),
        BatchDetailEvents.ChangedEdit({
          edit: { frameId: "frame-home", id: "mark-user" }
        }),
        BatchDetailEvents.RequestedUpdateMark({
          reviewId: "review-batch",
          frameId: "frame-home",
          markerId: "mark-user",
          change: {
            note: "Spacing and rhythm",
            color: "purple",
            shape: "ellipse"
          }
        }),
        BatchDetailEvents.ChangedEdit({ edit: null }),
        BatchDetailEvents.RequestedFocusDetail()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("ignores deletion while a draft locks the detail and locks every action while pending", () =>
    Effect.gen(function*() {
      const review = makeReview([home], {
        markers: [agentMark, userMark]
      })
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      yield* play.type(commentTextbox, "Draft comment")
      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.ChangedNote({
          note: { frameId: "frame-home", text: "Draft comment" }
        })
      ])

      play.root.setProps({
        ...detailProps(review, home),
        pending: true
      })
      yield* play.expect(okButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(commentTextbox).toBeDisabled()
      expect(play.root.emitted).toHaveLength(1)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("handles the configured screen keys and their guards", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      yield* pressKey("a", { editable: true })
      yield* pressKey("a", { modal: true })
      yield* pressKey("a", { repeat: true })
      yield* pressKey("a", { ctrl: true })
      yield* pressKey("a", { meta: true })
      yield* pressKey("a", { alt: true })
      yield* pressKey("a", { defaultPrevented: true })
      yield* pressKey("Escape")
      expect(play.root.emitted).toStrictEqual([])

      yield* pressKey("A")
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])
    }).pipe(Effect.scoped, Effect.provide(keyEvents())))

  it.effect("opens a mark with the edit key and cancels it with Escape", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      yield* pressKey("x")
      yield* play.expect(markTextbox).toBeFocused()
      yield* pressKey("a")
      yield* pressKey("x")
      yield* pressKey("Escape")
      yield* play.expect(markTextbox).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.ChangedMark({ mark: startMark }),
        BatchDetailEvents.ChangedMark({ mark: null }),
        BatchDetailEvents.RequestedFocusDetail()
      ])
    }).pipe(Effect.scoped, Effect.provide(keyEvents())))

  it.effect("keeps the mark draft while pending and focuses the detail on Escape", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      yield* pressKey("x")
      play.root.setProps({
        ...detailProps(review, home),
        pending: true
      })
      yield* pressKey("a")
      yield* pressKey("Escape")
      yield* play.expect(markTextbox).toExist()
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.ChangedMark({ mark: startMark }),
        BatchDetailEvents.RequestedFocusDetail()
      ])
    }).pipe(Effect.scoped, Effect.provide(keyEvents())))

  it.effect("follows updated labels and configured key names", () =>
    Effect.gen(function*() {
      const review = makeReview([home])
      const play = yield* HtmlPlay.make(
        Harness,
        detailProps(review, home)
      )
      yield* play.fire(pictureImage, "load")
      play.root.setProps({
        ...detailProps(review, home, {
          labels: hungarianLabels,
          acceptKey: "q",
          editKey: "w"
        })
      })

      const ok = HtmlLocator.role("button", {
        name: new RegExp("^" + hungarianLabels.ok)
      })
      const change = HtmlLocator.role("button", {
        name: new RegExp("^" + hungarianLabels.change)
      })
      yield* play
        .expect(Locator.inside(ok, Locator.attr("data-slot", "kbd")))
        .toHaveText("Q")
      yield* play
        .expect(Locator.inside(change, Locator.attr("data-slot", "kbd")))
        .toHaveText("W")
      yield* play.expect(ok).toExist()
      yield* play.expect(change).toExist()
      const commentField = HtmlLocator.role("textbox", {
        name: hungarianLabels.comment.title
      })
      yield* play.expect(commentField).toExist()

      yield* pressKey("a")
      expect(play.root.emitted).toStrictEqual([])
      yield* pressKey("q")
      expect(play.root.emitted).toStrictEqual([
        BatchDetailEvents.RequestedAccept({ frameId: "frame-home" })
      ])
    }).pipe(Effect.scoped, Effect.provide(keyEvents())))
})
