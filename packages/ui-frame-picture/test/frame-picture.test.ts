import { describe, expect, it } from "@effect/vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import type { ReviewStatus } from "@easter-review-desk/domain-schemas/review"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import type {
  MarkPen,
  PictureMarkDraft
} from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import { Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  FramePicture,
  FramePictureEvents,
  FramePictureProps
} from "../src/frame-picture.ts"
import type { FramePictureLabels } from "../src/frame-picture.ts"

const colorNames = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  purple: "Purple"
}

const shapeNames = {
  rect: "Rectangle",
  ellipse: "Circle"
}

const markOne = {
  id: "mark-1",
  name: "1. mark, 1. oldal, 800 px",
  row: {
    note: "Text of mark 1",
    edit: "Edit mark 1",
    delete: "Delete mark 1"
  }
}

const markTwo = {
  id: "mark-2",
  name: "2. mark, 1. oldal, 800 px",
  row: {
    note: "Text of mark 2",
    edit: "Edit mark 2",
    delete: "Delete mark 2"
  }
}

const markThree = {
  id: "mark-3",
  name: "3. mark, 2. oldal, 800 px",
  row: {
    note: "Text of mark 3",
    edit: "Edit mark 3",
    delete: "Delete mark 3"
  }
}

const markFour = {
  id: "mark-4",
  name: "4. mark, 1. oldal, 800 px",
  row: {
    note: "Text of mark 4",
    edit: "Edit mark 4",
    delete: "Delete mark 4"
  }
}

const labels: FramePictureLabels = {
  picture: "1. oldal, 800 px",
  list: {
    title: "Marks",
    empty: "No marks on this image",
    agent: "Agent",
    user: "You",
    edit: "Edit",
    delete: "Delete",
    color: "Mark color",
    colorNames,
    shape: "Mark shape",
    shapeNames,
    save: "Save",
    cancel: "Cancel"
  },
  marks: [markOne, markTwo, markThree, markFour]
}

const hungarianMarkThree = {
  id: "mark-3",
  name: "3. jelölés, 2. oldal, 800 px",
  row: {
    note: "A 3. jelölés szövege",
    edit: "A 3. jelölés szerkesztése",
    delete: "A 3. jelölés törlése"
  }
}

const hungarianLabels: FramePictureLabels = {
  picture: "1. oldal, 800 px",
  list: {
    title: "Megjegyzések",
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
  marks: [
    {
      id: "mark-1",
      name: "1. jelölés, 1. oldal, 800 px",
      row: {
        note: "Az 1. jelölés szövege",
        edit: "Az 1. jelölés szerkesztése",
        delete: "Az 1. jelölés törlése"
      }
    },
    {
      id: "mark-2",
      name: "2. jelölés, 1. oldal, 800 px",
      row: {
        note: "A 2. jelölés szövege",
        edit: "A 2. jelölés szerkesztése",
        delete: "A 2. jelölés törlése"
      }
    },
    hungarianMarkThree,
    {
      id: "mark-4",
      name: "4. jelölés, 1. oldal, 800 px",
      row: {
        note: "A 4. jelölés szövege",
        edit: "A 4. jelölés szerkesztése",
        delete: "A 4. jelölés törlése"
      }
    }
  ]
}

const shot = {
  id: "shot-1",
  src: "/media/shot-1.png",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

const frame: Frame = { id: "frame-1", page: "1. oldal", shot }
const secondFrame: Frame = {
  id: "frame-2",
  page: "2. oldal",
  shot: { ...shot, id: "shot-2", src: "/media/shot-2.png" }
}

const agentMark: Marker = {
  id: "mark-1",
  n: 1,
  author: "agent",
  x: 0.125,
  y: 0.25,
  w: 0.375,
  h: 0.5,
  note: "Check contrast",
  frameId: "frame-1"
}

const userMark: Marker = {
  id: "mark-2",
  n: 2,
  author: "user",
  color: "purple",
  shape: "ellipse",
  x: 0.5,
  y: 0.5,
  w: 0.25,
  h: 0.25,
  note: "Spacing",
  frameId: "frame-1"
}

const otherFrameMark: Marker = {
  id: "mark-3",
  n: 3,
  author: "user",
  x: 0.1,
  y: 0.1,
  w: 0.2,
  h: 0.2,
  note: "Other frame",
  frameId: "frame-2"
}

const anchoredMark: Marker = {
  id: "mark-4",
  n: 4,
  author: "user",
  x: 0.2,
  y: 0.2,
  w: 0.2,
  h: 0.2,
  note: "Anchored",
  frameId: "frame-1",
  anchor: { selector: "h1", text: "Title" }
}

interface ReviewInput {
  readonly status?: ReviewStatus
  readonly markers?: ReadonlyArray<Marker>
}

const makeReview = (input: ReviewInput = {}): BatchReview => ({
  id: "review-1",
  title: "Batch review",
  question: "Are the pictures right?",
  issueKey: "#135",
  sessionId: "session-135",
  page: "batch",
  tags: [],
  status: input.status ?? "waiting-user",
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: [],
  options: [],
  markers: input.markers ?? [agentMark, userMark],
  comments: [],
  kind: "batch",
  frames: [frame, secondFrame]
})

interface PictureInput {
  readonly review?: BatchReview
  readonly frame?: Frame
  readonly editing?: boolean
  readonly pen?: MarkPen
  readonly draft?: PictureMarkDraft | null
  readonly editingId?: string | null
  readonly labels?: FramePictureLabels
  readonly cancelKey?: string
}

const pictureProps = (input: PictureInput = {}): FramePictureProps => ({
  review: input.review ?? makeReview(),
  frame: input.frame ?? frame,
  editing: input.editing ?? false,
  pen: input.pen ?? { color: "blue", shape: "rect" },
  ...(input.draft === undefined ? { draft: null } : { draft: input.draft }),
  ...(input.editingId === undefined ? {} : { editingId: input.editingId }),
  labels: input.labels ?? labels,
  cancelKey: input.cancelKey ?? "Escape"
})

const Harness = Html.component({
  name: "FramePictureHarness",
  props: FramePictureProps,
  model: Schema.Null,
  message: FramePictureEvents,
  events: FramePictureEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    FramePicture(h, {
      props: h.props,
      onEmit: (event) => event,
      slots: {
        buttons: h.div.attr("data-slot-buttons", "").children(
          h.button
            .attr("type", "button")
            .on("click", () => FramePictureEvents.PictureSettled())
            .children("Accept frame")
        ),
        form: h.div.attr("data-slot-form", "").children("Mark form content")
      }
    })
})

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

const box = (width = 100, height = 100): Html.Rect =>
  rectAt(0, 0, width, height)

const measuredHost = () =>
  Layer.merge(
    TestHost.layer(),
    TestHtmlHost.layer({ measure: () => box() })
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

const image = Locator.tag("img")
const draft = Locator.attr("data-mark-draft")
const surface = Locator.className("review-desk-picture-mark-overlay-surface")
const preview = Locator.attr("data-mark-preview")
const rowButtons = "review-desk-picture-mark-list-row-button"

describe("FramePicture", () => {
  it.effect("renders the bounded picture, its shared mark overlay, list, buttons and form slots", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        pictureProps({
          review: makeReview({
            markers: [agentMark, userMark, otherFrameMark, anchoredMark]
          })
        })
      )
      const firstMark = HtmlLocator.role("button", {
        name: markOne.name
      })
      const secondMark = HtmlLocator.role("button", {
        name: markTwo.name
      })
      const badge = Locator.attr("data-slot", "badge")

      yield* play.expect(Locator.className("review-desk-frame-picture"))
        .toExist()
      yield* play
        .expect(Locator.className("review-desk-frame-picture-picture"))
        .toHaveStyle({ maxWidth: "800px" })
      yield* play.expect(image).toHaveAttributes({
        class: "review-desk-frame-picture-image",
        src: "/media/shot-1.png",
        alt: labels.picture
      })
      yield* play.expect(firstMark).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-mark review-desk-picture-mark-overlay-mark-button review-desk-tooltip-trigger",
        "data-color": "blue",
        "data-shape": "rect",
        "aria-label": markOne.name
      })
      yield* play.expect(firstMark).toHaveStyle({
        left: "12.5%",
        top: "25%",
        width: "37.5%",
        height: "50%"
      })
      yield* play.expect(secondMark).toHaveAttributes({
        "data-color": "purple",
        "data-shape": "ellipse",
        "aria-label": markTwo.name
      })
      yield* play.expect(secondMark).toHaveStyle({
        left: "50%",
        top: "50%",
        width: "25%",
        height: "25%"
      })
      yield* play.expect(Locator.inside(firstMark, badge)).toHaveText("1")
      yield* play.expect(Locator.inside(secondMark, badge)).toHaveText("2")
      yield* play
        .expect(
          HtmlLocator.role("button", { name: markThree.name })
        )
        .toBeAbsent()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: markFour.name })
        )
        .toBeAbsent()

      yield* play.expect(Locator.className("review-desk-picture-mark-list"))
        .toExist()
      yield* play.expect(Locator.text(labels.list.title)).toExist()
      yield* play.expect(Locator.attr("role", "listitem")).toHaveCount(2)
      yield* play.expect(Locator.text("Check contrast")).toExist()
      yield* play.expect(Locator.text("Spacing")).toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: "Edit mark 2" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: "Delete mark 2" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: "Edit mark 1" }))
        .toBeAbsent()

      yield* play
        .expect(Locator.className("review-desk-frame-picture-actions"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot-buttons")).toExist()
      yield* play.expect(Locator.attr("data-slot-form")).toHaveText(
        "Mark form content"
      )
      yield* play.click(
        HtmlLocator.role("button", { name: "Accept frame" })
      )
      expect(play.root.emitted).toStrictEqual([
        FramePictureEvents.PictureSettled()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("hides the buttons and edit actions outside the waiting state while keeping marks selectable", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        pictureProps({
          review: makeReview({ status: "decided" })
        })
      )

      yield* play.expect(Locator.attr("data-slot-buttons")).toBeAbsent()
      yield* play.expect(Locator.className("review-desk-frame-picture-actions"))
        .toBeAbsent()
      yield* play.expect(Locator.attr("data-slot-form")).toExist()
      yield* play.expect(Locator.attr("role", "listitem")).toHaveCount(2)
      yield* play
        .expect(HtmlLocator.role("button", { name: "Edit mark 2" }))
        .toBeAbsent()
      yield* play
        .expect(HtmlLocator.role("button", { name: "Delete mark 2" }))
        .toBeAbsent()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: markTwo.name })
        )
        .toExist()
      yield* play.expect(surface).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shares one selection between the overlay marks and the list rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, pictureProps())
      const firstMark = HtmlLocator.role("button", {
        name: markOne.name
      })
      const secondMark = HtmlLocator.role("button", {
        name: markTwo.name
      })
      const mutedRow = Locator.and(
        Locator.className(rowButtons),
        Locator.attr("data-variant", "muted")
      )
      const outlineRow = Locator.and(
        Locator.className(rowButtons),
        Locator.attr("data-variant", "outline")
      )

      yield* play.expect(firstMark).toHaveAttribute("aria-current", false)
      yield* play.expect(secondMark).toHaveAttribute("aria-current", false)
      yield* play.expect(mutedRow).toBeAbsent()

      yield* play.click(secondMark)
      yield* play.expect(secondMark).toHaveAttribute("aria-current", "true")
      yield* play.expect(firstMark).toHaveAttribute("aria-current", false)
      yield* play.expect(mutedRow).toHaveCount(1)
      yield* play.expect(outlineRow).toHaveCount(1)
      yield* play.expect(outlineRow).toHaveAttribute("aria-current", false)

      yield* play.click(outlineRow)
      yield* play.expect(firstMark).toHaveAttribute("aria-current", "true")
      yield* play.expect(secondMark).toHaveAttribute("aria-current", false)
      yield* play.expect(outlineRow).toHaveAttribute("aria-current", false)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("draws the draft rectangle and reports finished drags while editing", () =>
    Effect.gen(function*() {
      const props = pictureProps({
        editing: true,
        pen: { color: "green", shape: "ellipse" },
        draft: {
          x: 0.1,
          y: 0.2,
          w: 0.3,
          h: 0.4,
          color: "green",
          shape: "ellipse"
        }
      })
      const play = yield* HtmlPlay.make(Harness, props)

      yield* play.expect(draft).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-draft",
        "data-mark-draft": "",
        "aria-hidden": "true",
        "data-color": "green",
        "data-shape": "ellipse"
      })
      yield* play.expect(draft).toHaveStyle({
        left: "10%",
        top: "20%",
        width: "30%",
        height: "40%"
      })
      yield* play.expect(surface).toExist()

      yield* play.fire(surface, "pointerdown", pointerAt(25, 50))
      yield* play.fire(surface, "pointermove", pointerAt(50, 75))
      yield* play.expect(preview).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-preview",
        "data-mark-preview": "",
        "data-color": "green",
        "data-shape": "ellipse"
      })
      yield* play.expect(preview).toHaveStyle({
        left: "25%",
        top: "50%",
        right: "50%",
        bottom: "25%"
      })
      yield* play.fire(surface, "pointerup", pointerAt(75, 100))
      expect(play.root.emitted).toStrictEqual([
        FramePictureEvents.FinishedDraw({
          rect: { x: 0.25, y: 0.5, w: 0.5, h: 0.5 }
        })
      ])

      play.root.setProps({ ...props, editing: false })
      yield* play.expect(surface).toBeAbsent()
      yield* play.expect(draft).toBeAbsent()

      const tiny = yield* HtmlPlay.make(
        Harness,
        pictureProps({ editing: true })
      )
      yield* tiny.fire(surface, "pointerdown", pointerAt(40, 40))
      yield* tiny.fire(surface, "pointerup", pointerAt(41, 41))
      expect(tiny.root.emitted).toStrictEqual([
        FramePictureEvents.FinishedDraw({ rect: null })
      ])
    }).pipe(Effect.scoped, Effect.provide(measuredHost())))

  it.effect("reports the picture settled on load and on error", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, pictureProps())

      yield* play.fire(image, "load")
      expect(play.root.emitted).toStrictEqual([
        FramePictureEvents.PictureSettled()
      ])
      yield* play.fire(image, "error")
      expect(play.root.emitted).toStrictEqual([
        FramePictureEvents.PictureSettled(),
        FramePictureEvents.PictureSettled()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the shared mark editor, saves its change, cancels and reports deletion", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, pictureProps())
      const edit = HtmlLocator.role("button", { name: "Edit mark 2" })

      yield* play.click(edit)
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.expect(note).toHaveValue("Spacing")
      yield* play.expect(note).toBeFocused()
      yield* play.click(HtmlLocator.role("button", { name: "Purple" }))
      yield* play.expect(HtmlLocator.role("button", { name: "Purple" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.type(note, "Spacing and rhythm")
      yield* play.click(HtmlLocator.role("button", { name: "Green" }))
      yield* play.click(HtmlLocator.role("button", { name: "Circle" }))
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))
      yield* play.expect(Locator.tag("form")).toBeAbsent()

      yield* play.click(edit)
      yield* play.expect(
        HtmlLocator.role("textbox", { name: "Text of mark 2" })
      ).toHaveValue("Spacing")
      yield* play.click(HtmlLocator.role("button", { name: "Cancel" }))
      yield* play.expect(Locator.tag("form")).toBeAbsent()

      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )

      expect(play.root.emitted).toStrictEqual([
        FramePictureEvents.RequestedEdit({ id: "mark-2" }),
        FramePictureEvents.RequestedSave({
          reviewId: "review-1",
          markerId: "mark-2",
          change: {
            note: "Spacing and rhythm",
            color: "green",
            shape: "ellipse"
          }
        }),
        FramePictureEvents.RequestedEdit({ id: "mark-2" }),
        FramePictureEvents.RequestedCancelEdit({ id: "mark-2" }),
        FramePictureEvents.RequestedDelete({
          reviewId: "review-1",
          markerId: "mark-2"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("leaves the open editor to the parent when editingId is controlled", () =>
    Effect.gen(function*() {
      const initial = pictureProps({ editingId: null })
      const play = yield* HtmlPlay.make(Harness, initial)
      const edit = HtmlLocator.role("button", { name: "Edit mark 2" })

      yield* play.click(edit)
      yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()

      play.root.setProps({ ...initial, editingId: "mark-2" })
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.expect(note).toHaveValue("Spacing")

      play.root.setProps({ ...initial, editingId: null })
      yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()

      play.root.setProps({ ...initial, editingId: "mark-2" })
      yield* play.click(HtmlLocator.role("button", { name: "Cancel" }))
      yield* play.expect(
        HtmlLocator.role("textbox", { name: "Text of mark 2" })
      ).toExist()

      play.root.setProps({ ...initial, editingId: null })
      yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        FramePictureEvents.RequestedEdit({ id: "mark-2" }),
        FramePictureEvents.RequestedCancelEdit({ id: "mark-2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("resets the selection on a frame change and follows localized labels", () =>
    Effect.gen(function*() {
      const initial = pictureProps({
        review: makeReview({
          markers: [agentMark, userMark, otherFrameMark]
        })
      })
      const play = yield* HtmlPlay.make(Harness, initial)
      const firstMark = HtmlLocator.role("button", {
        name: markOne.name
      })
      yield* play.click(firstMark)
      yield* play.expect(firstMark).toHaveAttribute("aria-current", "true")

      play.root.setProps({
        ...initial,
        frame: secondFrame,
        labels: hungarianLabels
      })
      const thirdMark = HtmlLocator.role("button", {
        name: hungarianMarkThree.name
      })
      yield* play.expect(image).toHaveAttribute("alt", hungarianLabels.picture)
      yield* play.expect(firstMark).toBeAbsent()
      yield* play.expect(thirdMark).toExist()
      yield* play.expect(thirdMark).toHaveAttribute("aria-current", false)
      yield* play.expect(Locator.text(hungarianLabels.list.title)).toExist()
      yield* play.expect(Locator.text("Other frame")).toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: hungarianMarkThree.row.edit
          })
        )
        .toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the empty mark list text when the frame has no picture marks", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        pictureProps({
          review: makeReview({ markers: [] }),
          labels: { ...labels, marks: [] }
        })
      )

      yield* play.expect(Locator.attr("data-slot", "empty-description"))
        .toHaveText(labels.list.empty)
      yield* play.expect(Locator.attr("role", "listitem")).toBeAbsent()
      yield* play.expect(Locator.className("review-desk-picture-mark-overlay-mark"))
        .toBeAbsent()
      yield* play.expect(Locator.attr("data-slot-buttons")).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
