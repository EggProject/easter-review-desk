import { describe, expect, it } from "@effect/vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  DeleteMarkButton,
  DeleteMarkButtonEvents,
  DeleteMarkButtonProps,
  EditMarkButton,
  EditMarkButtonEvents,
  EditMarkButtonProps,
  MarkEditor,
  MarkEditorEvents,
  MarkEditorProps
} from "../src/mark-editor.ts"
import type {
  MarkEditorLabels,
  MarkEditorLook
} from "../src/mark-editor.ts"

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

const labels: MarkEditorLabels = {
  note: "Text of mark 2",
  color: "Mark color",
  colorNames,
  shape: "Mark shape",
  shapeNames,
  save: "Save",
  cancel: "Cancel"
}

const agentMarker: Marker = {
  id: "mark-1",
  n: 1,
  author: "agent",
  x: 0.125,
  y: 0.25,
  w: 0.375,
  h: 0.5,
  note: "Check contrast"
}

const userMarker: Marker = {
  id: "mark-2",
  n: 2,
  author: "user",
  color: "purple",
  shape: "ellipse",
  x: 0.5,
  y: 0.5,
  w: 0.25,
  h: 0.25,
  note: "Spacing"
}

interface EditorInput {
  readonly marker: Marker
  readonly reviewId?: string
  readonly look?: MarkEditorLook
  readonly labels?: MarkEditorLabels
  readonly cancelKey?: string
  readonly hint?: string
  readonly canSave?: boolean
  readonly disabled?: boolean
}

const editorProps = (input: EditorInput): MarkEditorProps => ({
  reviewId: input.reviewId ?? "review-1",
  marker: input.marker,
  labels: input.labels ?? labels,
  cancelKey: input.cancelKey ?? "Escape",
  ...(input.look === undefined ? {} : { look: input.look }),
  ...(input.hint === undefined ? {} : { hint: input.hint }),
  ...(input.canSave === undefined ? {} : { canSave: input.canSave }),
  ...(input.disabled === undefined ? {} : { disabled: input.disabled })
})

const Harness = Html.component({
  name: "MarkEditorHarness",
  props: Schema.Struct({
    props: MarkEditorProps
  }),
  model: Schema.Struct({}),
  message: MarkEditorEvents,
  events: MarkEditorEvents
}).make({
  init: () => ({}),
  update: ($, message) => $.emit(message),
  view: (h) =>
    MarkEditor(h, {
      props: h.props.props,
      onEmit: (event) => event
    })
})

const harnessProps = (props: MarkEditorProps) => ({ props })

const firstSave = (events: ReadonlyArray<MarkEditorEvents>) => {
  const event = events[0]
  return event === undefined
    ? undefined
    : MarkEditorEvents.match(event, {
        RequestedSave: (save) => save,
        RequestedCancel: () => undefined
      })
}

const EditHarness = Html.component({
  name: "EditMarkButtonHarness",
  props: EditMarkButtonProps,
  model: Schema.Null,
  message: EditMarkButtonEvents,
  events: EditMarkButtonEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    EditMarkButton(h, {
      props: h.props,
      onEmit: (event) => event
    })
})

const DeleteHarness = Html.component({
  name: "DeleteMarkButtonHarness",
  props: DeleteMarkButtonProps,
  model: Schema.Null,
  message: DeleteMarkButtonEvents,
  events: DeleteMarkButtonEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    DeleteMarkButton(h, {
      props: h.props,
      onEmit: (event) => event
    })
})

const RestoreRoute = Route.union({
  Editor: Route.make("/editor"),
  Other: Route.make("/other")
})

const RestoreMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: RestoreRoute },
  Ignored: {}
})

const RestoreHarness = Html.component({
  name: "MarkEditorRestoreHarness",
  props: Schema.Struct({ route: RestoreRoute }),
  model: Schema.Struct({ route: RestoreRoute }),
  message: RestoreMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: ($, message) =>
    message._tag === "ChangedRoute"
      ? $.evolve({ route: message.route })
      : $.model,
  subscriptions: ({ model }) => [
    Router.subscription(RestoreRoute, model.route, (route) =>
      RestoreMessage.ChangedRoute({ route })
    )
  ],
  view: (h, model) =>
    model.route._tag === "Editor"
      ? MarkEditor(h, {
          props: editorProps({
            marker: userMarker,
            look: "color-and-shape"
          }),
          onEmit: {
            RequestedSave: () => RestoreMessage.Ignored(),
            RequestedCancel: () => RestoreMessage.Ignored()
          }
        })
      : h.p("Other page")
})

interface HostCall {
  readonly operation: "scrollIntoView" | "select"
  readonly options: unknown
}

const pencilFirstPath =
  "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"

const trashPaths = [
  "M10 11v6",
  "M14 11v6",
  "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",
  "M3 6h18",
  "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
]

describe("MarkEditor", () => {
  it.effect("renders the marker note, chosen look and focus at the end", () => {
    const calls: Array<HostCall> = []
    const hostLayer = TestHtmlHost.layer({
      scrollIntoView: (_element, options) => {
        calls.push({ operation: "scrollIntoView", options })
      },
      select: (_element, options) => {
        calls.push({ operation: "select", options })
      }
    })
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: userMarker,
            look: "color-and-shape",
            hint: "What is still missing"
          })
        )
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })

      yield* play.expect(note).toBeFocused()
      yield* play.expect(note).toHaveValue("Spacing")
      yield* play.expect(HtmlLocator.role("group", { name: "Mark color" }))
        .toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Mark shape" }))
        .toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Purple" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(Locator.attr("data-slot", "field-description"))
        .toHaveText("What is still missing")
      yield* play.expect(HtmlLocator.role("button", { name: "Save" }))
        .toBeEnabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Cancel" }))
        .toBeEnabled()

      const scrollCalls = calls.filter(
        (call) => call.operation === "scrollIntoView"
      )
      const selectCalls = calls.filter((call) => call.operation === "select")
      expect(scrollCalls).toHaveLength(1)
      expect(scrollCalls[0]?.options).toMatchObject({ block: "nearest" })
      expect(selectCalls).toHaveLength(1)
      expect(selectCalls[0]?.options).toMatchObject({ start: 7 })
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), hostLayer))
    )
  })

  it.effect("keeps the default note-only look and falls back to the default color and shape", () =>
    Effect.gen(function*() {
      const noteOnly = yield* HtmlPlay.make(
        Harness,
        harnessProps(editorProps({ marker: agentMarker }))
      )
      yield* noteOnly.expect(Locator.tag("fieldset")).toBeAbsent()
      yield* noteOnly.expect(HtmlLocator.role("group", { name: "Mark color" }))
        .toBeAbsent()
      yield* noteOnly.expect(HtmlLocator.role("group", { name: "Mark shape" }))
        .toBeAbsent()
      yield* noteOnly.click(HtmlLocator.role("button", { name: "Save" }))
      expect(noteOnly.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedSave({
          reviewId: "review-1",
          markerId: "mark-1",
          change: { note: "Check contrast" }
        })
      ])

      const look = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: agentMarker,
            look: "color-and-shape"
          })
        )
      )
      yield* look.expect(HtmlLocator.role("button", { name: "Blue" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* look.expect(HtmlLocator.role("button", { name: "Rectangle" }))
        .toHaveAttribute("aria-pressed", "true")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("edits the note and both look controls and requests the full change", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: userMarker,
            look: "color-and-shape",
            reviewId: "review-7"
          })
        )
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })

      yield* play.type(note, "Spacing and rhythm")
      yield* play.click(HtmlLocator.role("button", { name: "Green" }))
      yield* play.click(HtmlLocator.role("button", { name: "Rectangle" }))
      yield* play.expect(HtmlLocator.role("button", { name: "Green" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Rectangle" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))

      expect(play.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedSave({
          reviewId: "review-7",
          markerId: "mark-2",
          change: {
            note: "Spacing and rhythm",
            color: "green",
            shape: "rect"
          }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("requests a color-only change and a note-only change for their looks", () =>
    Effect.gen(function*() {
      const colorPlay = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: userMarker,
            look: "color"
          })
        )
      )
      yield* colorPlay.expect(HtmlLocator.role("group", { name: "Mark shape" }))
        .toBeAbsent()
      yield* colorPlay.click(HtmlLocator.role("button", { name: "Yellow" }))
      yield* colorPlay.click(HtmlLocator.role("button", { name: "Save" }))
      expect(colorPlay.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedSave({
          reviewId: "review-1",
          markerId: "mark-2",
          change: { note: "Spacing", color: "yellow" }
        })
      ])
      const colorSave = firstSave(colorPlay.root.emitted)
      expect(colorSave).toBeDefined()
      expect(colorSave?.change).not.toHaveProperty("shape")

      const notePlay = yield* HtmlPlay.make(
        Harness,
        harnessProps(editorProps({ marker: userMarker, look: "none" }))
      )
      yield* notePlay.type(
        HtmlLocator.role("textbox", { name: "Text of mark 2" }),
        "Only the note"
      )
      yield* notePlay.click(HtmlLocator.role("button", { name: "Save" }))
      expect(notePlay.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedSave({
          reviewId: "review-1",
          markerId: "mark-2",
          change: { note: "Only the note" }
        })
      ])
      const noteSave = firstSave(notePlay.root.emitted)
      expect(noteSave).toBeDefined()
      expect(noteSave?.change).not.toHaveProperty("color")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps Save disabled for a whitespace note and rejects its submit until text is typed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: { ...agentMarker, note: "   " },
            look: "none"
          })
        )
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      const save = HtmlLocator.role("button", { name: "Save" })

      yield* play.expect(save).toBeDisabled()
      yield* play.submit(note)
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])
      yield* play.type(note, "  Ready note  ")
      yield* play.expect(save).toBeEnabled()
      yield* play.click(save)

      expect(play.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedSave({
          reviewId: "review-1",
          markerId: "mark-1",
          change: { note: "  Ready note  " }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("honors canSave and disabled while keeping Cancel usable", () =>
    Effect.gen(function*() {
      const cannotSave = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({ marker: agentMarker, look: "none", canSave: false })
        )
      )
      const blockedNote = HtmlLocator.role("textbox", {
        name: "Text of mark 2"
      })
      yield* cannotSave.expect(HtmlLocator.role("button", { name: "Save" }))
        .toBeDisabled()
      yield* cannotSave.expect(HtmlLocator.role("button", { name: "Cancel" }))
        .toBeEnabled()
      yield* cannotSave.submit(blockedNote)
      yield* cannotSave.expectIgnored()
      yield* cannotSave.click(
        HtmlLocator.role("button", { name: "Cancel" })
      )
      expect(cannotSave.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedCancel()
      ])

      const disabled = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: userMarker,
            look: "color-and-shape",
            disabled: true
          })
        )
      )
      yield* disabled.expect(
        HtmlLocator.role("textbox", { name: "Text of mark 2" })
      ).toBeDisabled()
      yield* disabled.expect(Locator.attr("data-slot", "field"))
        .toHaveAttribute("data-disabled", "true")
      yield* disabled.expect(Locator.tag("fieldset"))
        .toHaveAttribute("disabled")
      yield* disabled.expect(HtmlLocator.role("button", { name: "Green" }))
        .toBeDisabled()
      yield* disabled.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toBeDisabled()
      yield* disabled.expect(HtmlLocator.role("button", { name: "Save" }))
        .toBeDisabled()
      yield* disabled.expect(HtmlLocator.role("button", { name: "Cancel" }))
        .toBeEnabled()
      yield* disabled.click(HtmlLocator.role("button", { name: "Cancel" }))
      expect(disabled.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("cancels on Cancel and on the cancel key outside composition", () =>
    Effect.gen(function*() {
      const buttonCancel = yield* HtmlPlay.make(
        Harness,
        harnessProps(editorProps({ marker: agentMarker, look: "none" }))
      )
      yield* buttonCancel.click(
        HtmlLocator.role("button", { name: "Cancel" })
      )
      expect(buttonCancel.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedCancel()
      ])

      const keyCancel = yield* HtmlPlay.make(
        Harness,
        harnessProps(editorProps({ marker: agentMarker, look: "none" }))
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* keyCancel.keydown(note, "Escape", { composing: true })
      yield* keyCancel.expectIgnored()
      yield* keyCancel.keydown(note, "Enter")
      yield* keyCancel.expectIgnored()
      yield* keyCancel.keydown(note, "Escape")
      expect(keyCancel.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("uses the cancel key supplied by the caller", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: agentMarker,
            look: "none",
            cancelKey: "F2"
          })
        )
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.keydown(note, "Escape")
      yield* play.expectIgnored()
      yield* play.keydown(note, "F2")
      expect(play.root.emitted).toStrictEqual([
        MarkEditorEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("resets its values when the marker changes and keeps them across look changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          editorProps({
            marker: userMarker,
            look: "color-and-shape"
          })
        )
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.type(note, "Edited note")
      yield* play.click(HtmlLocator.role("button", { name: "Green" }))
      yield* play.click(HtmlLocator.role("button", { name: "Rectangle" }))

      play.root.setProps(
        harnessProps(
          editorProps({
            marker: { ...userMarker, note: "Server note" },
            look: "color-and-shape"
          })
        )
      )
      yield* play.expect(note).toHaveValue("Edited note")
      yield* play.expect(HtmlLocator.role("button", { name: "Green" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Rectangle" }))
        .toHaveAttribute("aria-pressed", "true")

      play.root.setProps(
        harnessProps(
          editorProps({
            marker: agentMarker,
            look: "color-and-shape"
          })
        )
      )
      yield* play.expect(HtmlLocator.role("textbox", { name: "Text of mark 2" }))
        .toHaveValue("Check contrast")
      yield* play.expect(HtmlLocator.role("button", { name: "Blue" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Rectangle" }))
        .toHaveAttribute("aria-pressed", "true")

      yield* play.type(
        HtmlLocator.role("textbox", { name: "Text of mark 2" }),
        "Kept note"
      )
      play.root.setProps(
        harnessProps(
          editorProps({
            marker: agentMarker,
            look: "none"
          })
        )
      )
      yield* play.expect(HtmlLocator.role("textbox", { name: "Text of mark 2" }))
        .toHaveValue("Kept note")
      yield* play.expect(Locator.tag("fieldset")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("does not restore a half-written draft after Back", () => {
    const history = Router.memoryHistory("/editor")
    const appLayer = Router.memory({ routes: RestoreRoute, history }).pipe(
      Layer.provideMerge(TestHost.layer())
    )
    return Effect.gen(function*() {
      const router = yield* Router.Router
      const play = yield* HtmlPlay.make(RestoreHarness, {
        route: RestoreRoute.Editor()
      })
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })

      yield* play.expect(note).toHaveValue("Spacing")
      yield* play.type(note, "Half written note")
      yield* play.expect(note).toHaveValue("Half written note")

      yield* router.push(RestoreRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()
      yield* play.expect(note).toBeAbsent()

      yield* router.back
      yield* play.expect(note).toHaveValue("Spacing")
      yield* play.expect(HtmlLocator.role("button", { name: "Save" }))
        .toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(appLayer))
  })
})

describe("EditMarkButton and DeleteMarkButton", () => {
  it.effect("renders the edit action with its pencil icon, tooltip and typed event", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(EditHarness, {
        marker: userMarker,
        label: "Edit mark 2",
        tooltip: "Edit"
      })
      const button = HtmlLocator.role("button", { name: "Edit mark 2" })

      yield* play.expect(button).toHaveAttributes({
        type: "button",
        "data-variant": "ghost",
        "data-size": "icon-sm",
        "aria-label": "Edit mark 2",
        disabled: false,
        "aria-disabled": false,
        "data-disabled": false
      })
      yield* play.expect(button).toHaveAccessibleName("Edit mark 2")
      yield* play.expect(
        Locator.className("review-desk-mark-editor-action")
      ).toExist()
      yield* play.expect(
        Locator.inside(button, Locator.tag("svg"))
      ).toHaveAttributes({
        class: "lucide lucide-pencil",
        xmlns: "http://www.w3.org/2000/svg",
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true",
        "data-icon": "inline-start"
      })
      yield* play.expect(
        Locator.inside(button, Locator.attr("d", pencilFirstPath))
      ).toExist()
      yield* play.expect(
        Locator.inside(button, Locator.attr("d", "m15 5 4 4"))
      ).toExist()
      yield* play.expect(Locator.inside(button, Locator.tag("path")))
        .toHaveCount(2)

      const attributes = play.root.get(button).attrs
      expect(attributes?.["aria-describedby"]).toBeDefined()
      yield* play.focus(button)
      yield* play.expect(button).toHaveAttribute("data-popup-open")
      yield* play.expect(Locator.text("Edit")).toExist()
      yield* play.blur(button)
      yield* play.expect(button).toHaveAttribute("data-popup-open", false)

      yield* play.click(button)
      expect(play.root.emitted).toStrictEqual([
        EditMarkButtonEvents.RequestedEdit({ markerId: "mark-2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the edit action inactive while disabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(EditHarness, {
        marker: userMarker,
        label: "Edit mark 2",
        tooltip: "Edit",
        disabled: true
      })
      const button = HtmlLocator.role("button", { name: "Edit mark 2" })

      yield* play.expect(button).toBeDisabled()
      yield* play.expect(button).toHaveAttribute("disabled")
      yield* play.expect(button).toHaveAttribute("data-disabled")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders the delete action with its trash icon, tooltip and typed event", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DeleteHarness, {
        reviewId: "review-9",
        marker: userMarker,
        label: "Delete mark 2",
        tooltip: "Delete"
      })
      const button = HtmlLocator.role("button", { name: "Delete mark 2" })

      yield* play.expect(button).toHaveAttributes({
        type: "button",
        "data-variant": "ghost",
        "data-size": "icon-sm",
        "aria-label": "Delete mark 2",
        disabled: false,
        "aria-disabled": false,
        "data-disabled": false
      })
      yield* play.expect(
        Locator.inside(button, Locator.tag("svg"))
      ).toHaveAttributes({
        class: "lucide lucide-trash lucide-trash-2",
        xmlns: "http://www.w3.org/2000/svg",
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true"
      })
      yield* play.expect(
        Locator.inside(button, Locator.tag("svg"))
      ).toHaveAttribute("data-icon", false)
      for (const path of trashPaths) {
        yield* play.expect(
          Locator.inside(button, Locator.attr("d", path))
        ).toExist()
      }
      yield* play.expect(Locator.inside(button, Locator.tag("path")))
        .toHaveCount(5)

      yield* play.focus(button)
      yield* play.expect(button).toHaveAttribute("data-popup-open")
      yield* play.expect(Locator.text("Delete")).toExist()
      yield* play.blur(button)
      yield* play.expect(button).toHaveAttribute("data-popup-open", false)

      yield* play.click(button)
      expect(play.root.emitted).toStrictEqual([
        DeleteMarkButtonEvents.RequestedDelete({
          reviewId: "review-9",
          markerId: "mark-2"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the delete action inactive while disabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DeleteHarness, {
        reviewId: "review-9",
        marker: userMarker,
        label: "Delete mark 2",
        tooltip: "Delete",
        disabled: true
      })
      const button = HtmlLocator.role("button", { name: "Delete mark 2" })

      yield* play.expect(button).toBeDisabled()
      yield* play.expect(button).toHaveAttribute("disabled")
      yield* play.expect(button).toHaveAttribute("data-disabled")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
