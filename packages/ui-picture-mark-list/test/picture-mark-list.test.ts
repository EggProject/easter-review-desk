import { describe, expect, it } from "@effect/vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  PictureMarkList,
  PictureMarkListEvents,
  PictureMarkListProps
} from "../src/picture-mark-list.ts"
import type {
  PictureMarkListLabels,
  PictureMarkListRow
} from "../src/picture-mark-list.ts"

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

const labels: PictureMarkListLabels = {
  title: "Marks",
  empty: "No marks",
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
}

const hungarianLabels: PictureMarkListLabels = {
  title: "Megjegyzések",
  empty: "Nincs még képjelölés",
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

const secondUserMarker: Marker = {
  id: "mark-3",
  n: 3,
  author: "user",
  color: "green",
  shape: "rect",
  x: 0.2,
  y: 0.3,
  w: 0.2,
  h: 0.2,
  note: "Contrast"
}

const rowFor = (marker: Marker, label?: string): PictureMarkListRow => ({
  marker,
  ...(label === undefined ? {} : { label }),
  labels: {
    note: "Text of mark " + String(marker.n),
    edit: "Edit mark " + String(marker.n),
    delete: "Delete mark " + String(marker.n)
  }
})

const hungarianRow = (
  marker: Marker,
  label?: string
): PictureMarkListRow => ({
  marker,
  ...(label === undefined ? {} : { label }),
  labels: {
    note: "A " + String(marker.n) + ". jelölés szövege",
    edit: String(marker.n) + ". jelölés szerkesztése",
    delete: String(marker.n) + ". jelölés törlése"
  }
})

interface ListInput {
  readonly rows: ReadonlyArray<PictureMarkListRow>
  readonly labels?: PictureMarkListLabels
  readonly selectedId?: string
  readonly reviewId?: string
  readonly editingId?: string | null
  readonly cancelKey?: string
}

const listProps = (input: ListInput): PictureMarkListProps => ({
  rows: input.rows,
  labels: input.labels ?? labels,
  cancelKey: input.cancelKey ?? "Escape",
  ...(input.selectedId === undefined ? {} : { selectedId: input.selectedId }),
  ...(input.reviewId === undefined ? {} : { reviewId: input.reviewId }),
  ...(input.editingId === undefined ? {} : { editingId: input.editingId })
})

const Harness = Html.component({
  name: "PictureMarkListHarness",
  props: PictureMarkListProps,
  model: Schema.Struct({}),
  message: PictureMarkListEvents,
  events: PictureMarkListEvents
}).make({
  init: () => ({}),
  update: ($, message) => $.emit(message),
  view: (h) =>
    PictureMarkList(h, {
      props: h.props,
      onEmit: (event) => event
    })
})

const RestoreRoute = Route.union({
  Marks: Route.make("/marks"),
  Other: Route.make("/other")
})

const RestoreMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: RestoreRoute },
  Ignored: {}
})

const RestoreHarness = Html.component({
  name: "PictureMarkListRestoreHarness",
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
    model.route._tag === "Marks"
      ? PictureMarkList(h, {
          props: listProps({
            rows: [rowFor(userMarker), rowFor(secondUserMarker)],
            reviewId: "review-1"
          }),
          onEmit: {
            SelectedMark: () => RestoreMessage.Ignored(),
            RequestedEdit: () => RestoreMessage.Ignored(),
            RequestedDelete: () => RestoreMessage.Ignored(),
            RequestedSave: () => RestoreMessage.Ignored(),
            RequestedCancelEdit: () => RestoreMessage.Ignored()
          }
        })
      : h.p("Other page")
})

const rowButtonClass = "review-desk-picture-mark-list-row-button"
const badgeClass = "review-desk-picture-mark-list-badge"

describe("PictureMarkList", () => {
  it.effect("shows the title and the empty description without a list when there are no rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, listProps({ rows: [] }))
      const section = Locator.className("review-desk-picture-mark-list")
      const heading = Locator.tag("h2")

      yield* play.expect(section).toExist()
      yield* play.expect(heading).toHaveText("Marks")
      yield* play.expect(Locator.attr("data-slot", "empty")).toExist()
      yield* play.expect(Locator.attr("data-slot", "empty-description"))
        .toHaveText("No marks")
      yield* play.expect(
        Locator.className("review-desk-picture-mark-list-empty")
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "item-group")).toBeAbsent()
      yield* play.expect(Locator.attr("role", "listitem")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button")).toBeAbsent()

      const sectionAttrs = play.root.get(section).attrs
      const headingAttrs = play.root.get(heading).attrs
      expect(sectionAttrs?.["aria-labelledby"]).toBeDefined()
      expect(sectionAttrs?.["aria-labelledby"]).toBe(headingAttrs?.id)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders rows with author, optional label, note badge, selection highlight and no actions without a review", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(agentMarker), rowFor(userMarker, "Left")],
          selectedId: "mark-2"
        })
      )
      const section = Locator.className("review-desk-picture-mark-list")
      const heading = Locator.tag("h2")
      const group = Locator.attr("data-slot", "item-group")
      const outlineButton = Locator.and(
        Locator.className(rowButtonClass),
        Locator.attr("data-variant", "outline")
      )
      const selectedButton = Locator.and(
        Locator.className(rowButtonClass),
        Locator.attr("data-variant", "muted")
      )

      yield* play.expect(
        Locator.className("review-desk-picture-mark-list-group")
      ).toExist()
      yield* play.expect(group).toHaveAttributes({
        role: "list",
        "data-slot": "item-group"
      })
      const sectionAttrs = play.root.get(section).attrs
      const headingAttrs = play.root.get(heading).attrs
      const groupAttrs = play.root.get(group).attrs
      expect(groupAttrs?.["aria-labelledby"]).toBeDefined()
      expect(groupAttrs?.["aria-labelledby"]).toBe(headingAttrs?.id)
      expect(sectionAttrs?.["aria-labelledby"]).toBe(headingAttrs?.id)

      yield* play.expect(
        Locator.className("review-desk-picture-mark-list-row")
      ).toHaveCount(2)
      yield* play.expect(Locator.attr("role", "listitem")).toHaveCount(2)
      yield* play.expect(Locator.className(rowButtonClass)).toHaveCount(2)
      yield* play.expect(HtmlLocator.role("button")).toHaveCount(2)
      yield* play.expect(outlineButton).toHaveAttributes({
        type: "button",
        "data-slot": "item",
        "data-variant": "outline",
        "data-size": "sm"
      })
      yield* play.expect(outlineButton).toHaveAttribute("aria-current", false)
      yield* play.expect(selectedButton).toHaveAttributes({
        type: "button",
        "data-slot": "item",
        "data-variant": "muted",
        "data-size": "sm",
        "aria-current": "true"
      })

      yield* play.expect(
        Locator.and(
          Locator.className("review-desk-item"),
          Locator.className(rowButtonClass)
        )
      ).toHaveCount(2)
      const blueBadge = Locator.and(
        Locator.className(badgeClass),
        Locator.attr("data-color", "blue")
      )
      const purpleBadge = Locator.and(
        Locator.className(badgeClass),
        Locator.attr("data-color", "purple")
      )
      yield* play.expect(blueBadge).toHaveAttributes({
        "data-slot": "badge",
        "data-variant": "default",
        "data-color": "blue"
      })
      yield* play.expect(blueBadge).toHaveText("1")
      yield* play.expect(purpleBadge).toHaveAttributes({
        "data-slot": "badge",
        "data-variant": "default",
        "data-color": "purple"
      })
      yield* play.expect(purpleBadge).toHaveText("2")
      yield* play.expect(Locator.text("Agent")).toExist()
      yield* play.expect(Locator.text("You · Left")).toExist()
      yield* play.expect(Locator.text("Check contrast")).toExist()
      yield* play.expect(Locator.text("Spacing")).toExist()

      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 1" })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 1" })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      ).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("focuses and selects a row with its typed selection event", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(userMarker)],
          selectedId: "mark-2"
        })
      )
      const rowButton = Locator.className(rowButtonClass)

      yield* play.focus(rowButton)
      yield* play.expect(rowButton).toBeFocused()
      yield* play.expect(rowButton).toHaveAttributes({
        type: "button",
        "data-variant": "muted",
        "aria-current": "true"
      })
      yield* play.click(rowButton)
      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.SelectedMark({ id: "mark-2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens the editor for a user mark, disables other actions and saves its change", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [
            rowFor(userMarker),
            rowFor(secondUserMarker),
            rowFor(agentMarker)
          ],
          reviewId: "review-1"
        })
      )

      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      ).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      ).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 3" })
      ).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 3" })
      ).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 1" })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 1" })
      ).toBeAbsent()

      yield* play.click(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      )
      yield* play.expect(Locator.tag("form")).toExist()
      yield* play.expect(Locator.className("review-desk-picture-mark-form"))
        .toExist()
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.expect(note).toHaveValue("Spacing")
      yield* play.expect(HtmlLocator.role("button", { name: "Save" }))
        .toBeEnabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Cancel" }))
        .toBeEnabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Purple" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 3" })
      ).toBeDisabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 3" })
      ).toBeDisabled()

      yield* play.type(note, "Spacing and rhythm")
      yield* play.click(HtmlLocator.role("button", { name: "Green" }))
      yield* play.click(HtmlLocator.role("button", { name: "Rectangle" }))
      yield* play.click(HtmlLocator.role("button", { name: "Save" }))

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedSave({
          reviewId: "review-1",
          markerId: "mark-2",
          change: {
            note: "Spacing and rhythm",
            color: "green",
            shape: "rect"
          }
        })
      ])
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      ).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 3" })
      ).toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports deletion for a user mark and hides actions without a review", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(userMarker), rowFor(agentMarker)],
          reviewId: "review-1"
        })
      )

      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 1" })
      ).toBeAbsent()
      yield* play.click(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      )
      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedDelete({
          reviewId: "review-1",
          markerId: "mark-2"
        })
      ])
      yield* play.expect(Locator.tag("form")).toBeAbsent()

      const readOnly = yield* HtmlPlay.make(
        Harness,
        listProps({ rows: [rowFor(userMarker)], cancelKey: "Escape" })
      )
      yield* readOnly.expect(
        HtmlLocator.role("button", { name: "Edit mark 2" })
      ).toBeAbsent()
      yield* readOnly.expect(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      ).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("cancels editing from Cancel and with Escape without saving or double cancelling", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(userMarker)],
          reviewId: "review-1"
        })
      )
      const edit = HtmlLocator.role("button", { name: "Edit mark 2" })
      const cancel = HtmlLocator.role("button", { name: "Cancel" })

      yield* play.click(edit)
      yield* play.click(cancel)
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(edit).toBeEnabled()

      yield* play.click(edit)
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.focus(note)
      yield* play.press("Escape")
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(edit).toBeEnabled()

      yield* play.click(edit)
      const save = HtmlLocator.role("button", { name: "Save" })
      yield* play.focus(save)
      yield* play.press("Escape")
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(edit).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("ignores composing, modal and other keys, and cancels with the configured cancel key", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(userMarker)],
          reviewId: "review-1",
          cancelKey: "F2"
        })
      )
      const edit = HtmlLocator.role("button", { name: "Edit mark 2" })

      yield* play.click(edit)
      yield* play.focus(HtmlLocator.role("button", { name: "Save" }))
      yield* play.press("Escape", { composing: true })
      yield* play.expectIgnored()
      yield* play.press("Escape", { modal: true })
      yield* play.expectIgnored()
      yield* play.press("Escape")
      yield* play.expectIgnored()
      yield* play.expect(Locator.tag("form")).toExist()
      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" })
      ])

      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.focus(note)
      yield* play.keydown(note, "F2", { composing: true })
      yield* play.expectIgnored()
      yield* play.expect(Locator.tag("form")).toExist()
      yield* play.press("F2")
      yield* play.expect(Locator.tag("form")).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("leaves editing state to the parent when editingId is controlled", () =>
    Effect.gen(function*() {
      const rows = [rowFor(userMarker), rowFor(secondUserMarker)]
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows,
          reviewId: "review-1",
          editingId: null
        })
      )
      const edit = HtmlLocator.role("button", { name: "Edit mark 2" })
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })

      yield* play.click(edit)
      yield* play.expect(note).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: "Edit mark 2" }))
        .toExist()

      play.root.setProps(
        listProps({
          rows,
          reviewId: "review-1",
          editingId: "mark-2"
        })
      )
      yield* play.expect(note).toExist()
      yield* play.expect(edit).toBeAbsent()
      yield* play.focus(HtmlLocator.role("button", { name: "Save" }))
      yield* play.press("Escape")
      yield* play.expect(note).toExist()
      yield* play.click(HtmlLocator.role("button", { name: "Cancel" }))
      yield* play.expect(note).toExist()
      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" })
      ])

      play.root.setProps(
        listProps({
          rows,
          reviewId: "review-1",
          editingId: null
        })
      )
      yield* play.expect(note).toBeAbsent()
      yield* play.expect(edit).toBeEnabled()

      play.root.setProps(
        listProps({
          rows,
          reviewId: "review-1",
          editingId: secondUserMarker.id
        })
      )
      yield* play.expect(
        HtmlLocator.role("textbox", { name: "Text of mark 3" })
      ).toHaveValue(secondUserMarker.note)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("ignores an agent editing id without blocking edits to user marks", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(agentMarker), rowFor(userMarker)],
          reviewId: "review-1",
          editingId: agentMarker.id
        })
      )
      yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: "Save" })).toBeAbsent()
      yield* play.click(HtmlLocator.role("button", { name: "Edit mark 2" }))
      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: userMarker.id })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes a live editor when the row no longer belongs to the user", () =>
    Effect.gen(function*() {
      const owned = rowFor(userMarker)
      const replaced = rowFor({ ...userMarker, author: "agent" })
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({ rows: [owned], reviewId: "review-1" })
      )
      yield* play.click(HtmlLocator.role("button", { name: "Edit mark 2" }))
      yield* play.expect(HtmlLocator.role("textbox")).toHaveValue(userMarker.note)
      play.root.setProps(listProps({ rows: [replaced], reviewId: "review-1" }))
      yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()
      play.root.setProps(listProps({ rows: [owned], reviewId: "review-1" }))
      yield* play.expect(HtmlLocator.role("button", { name: "Edit mark 2" })).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: userMarker.id }),
        PictureMarkListEvents.RequestedCancelEdit({ id: userMarker.id })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("follows changed rows and localized labels in the rows and the editor", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({ rows: [], labels: hungarianLabels })
      )

      yield* play.expect(Locator.tag("h2")).toHaveText("Megjegyzések")
      yield* play.expect(Locator.attr("data-slot", "empty-description"))
        .toHaveText("Nincs még képjelölés")
      yield* play.expect(HtmlLocator.role("button")).toBeAbsent()

      play.root.setProps(
        listProps({
          rows: [
            hungarianRow({ ...userMarker, note: "Távolság" }, "Bal oldal")
          ],
          labels: hungarianLabels,
          reviewId: "review-1"
        })
      )
      yield* play.expect(Locator.attr("data-slot", "empty")).toBeAbsent()
      yield* play.expect(Locator.text("Te · Bal oldal")).toExist()
      yield* play.expect(Locator.text("Távolság")).toExist()
      const edit = HtmlLocator.role("button", {
        name: "2. jelölés szerkesztése"
      })
      const remove = HtmlLocator.role("button", {
        name: "2. jelölés törlése"
      })
      yield* play.expect(edit).toExist()
      yield* play.expect(remove).toExist()

      yield* play.click(edit)
      const note = HtmlLocator.role("textbox", {
        name: "A 2. jelölés szövege"
      })
      yield* play.expect(note).toHaveValue("Távolság")
      yield* play.expect(
        HtmlLocator.role("group", { name: "Jelölés színe" })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("group", { name: "Jelölés alakja" })
      ).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Lila" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Kör" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Mentés" }))
        .toBeEnabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Mégse" }))
        .toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("cancels editing once when the edited mark leaves the rows and enables the other actions", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [
            rowFor(userMarker),
            rowFor(secondUserMarker),
            rowFor(agentMarker)
          ],
          reviewId: "review-1"
        })
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      const editSecond = HtmlLocator.role("button", { name: "Edit mark 3" })
      const deleteSecond = HtmlLocator.role("button", {
        name: "Delete mark 3"
      })

      yield* play.click(HtmlLocator.role("button", { name: "Edit mark 2" }))
      yield* play.type(note, "Unsaved draft")
      play.root.setProps(
        listProps({
          rows: [rowFor(secondUserMarker), rowFor(agentMarker)],
          reviewId: "review-1"
        })
      )
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: "Edit mark 2" }))
        .toBeAbsent()
      yield* play.expect(editSecond).toBeEnabled()
      yield* play.expect(deleteSecond).toBeEnabled()

      play.root.setProps(
        listProps({
          rows: [rowFor(secondUserMarker)],
          reviewId: "review-1"
        })
      )
      yield* play.expect(editSecond).toBeEnabled()
      yield* play.expect(deleteSecond).toBeEnabled()
      yield* play.click(deleteSecond)
      yield* play.click(editSecond)
      yield* play.expect(
        HtmlLocator.role("textbox", { name: "Text of mark 3" })
      ).toHaveValue("Contrast")
      yield* play.click(HtmlLocator.role("button", { name: "Cancel" }))
      yield* play.expect(editSecond).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedDelete({
          reviewId: "review-1",
          markerId: "mark-3"
        }),
        PictureMarkListEvents.RequestedEdit({ id: "mark-3" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-3" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("cancels the old edited id once when rows replace it with another id", () =>
    Effect.gen(function*() {
      const replacementMarker: Marker = {
        ...userMarker,
        id: "mark-9",
        n: 9,
        note: "Replacement"
      }
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(userMarker), rowFor(secondUserMarker)],
          reviewId: "review-1"
        })
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })

      yield* play.click(HtmlLocator.role("button", { name: "Edit mark 2" }))
      yield* play.type(note, "Unsaved draft")
      play.root.setProps(
        listProps({
          rows: [rowFor(replacementMarker), rowFor(secondUserMarker)],
          reviewId: "review-1"
        })
      )
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: "Edit mark 2" }))
        .toBeAbsent()
      const editReplacement = HtmlLocator.role("button", {
        name: "Edit mark 9"
      })
      const deleteReplacement = HtmlLocator.role("button", {
        name: "Delete mark 9"
      })
      const editSecond = HtmlLocator.role("button", { name: "Edit mark 3" })
      const deleteSecond = HtmlLocator.role("button", {
        name: "Delete mark 3"
      })
      yield* play.expect(editReplacement).toBeEnabled()
      yield* play.expect(deleteReplacement).toBeEnabled()
      yield* play.expect(editSecond).toBeEnabled()
      yield* play.expect(deleteSecond).toBeEnabled()

      yield* play.click(editReplacement)
      yield* play.expect(
        HtmlLocator.role("textbox", { name: "Text of mark 9" })
      ).toHaveValue("Replacement")
      yield* play.click(HtmlLocator.role("button", { name: "Cancel" }))

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedEdit({ id: "mark-9" }),
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-9" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the editor and its draft when rows change but the edited mark stays", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [
            rowFor(userMarker),
            rowFor(secondUserMarker),
            rowFor(agentMarker)
          ],
          reviewId: "review-1"
        })
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      const editSecond = HtmlLocator.role("button", { name: "Edit mark 3" })
      const deleteSecond = HtmlLocator.role("button", {
        name: "Delete mark 3"
      })

      yield* play.click(HtmlLocator.role("button", { name: "Edit mark 2" }))
      yield* play.type(note, "Draft kept")
      play.root.setProps(
        listProps({
          rows: [
            rowFor(agentMarker),
            rowFor(secondUserMarker),
            rowFor({ ...userMarker, note: "Server note" })
          ],
          reviewId: "review-1"
        })
      )
      yield* play.expect(Locator.tag("form")).toExist()
      yield* play.expect(note).toHaveValue("Draft kept")
      yield* play.expect(editSecond).toBeDisabled()
      yield* play.expect(deleteSecond).toBeDisabled()

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedEdit({ id: "mark-2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("cancels once for a controlled editing id that leaves the rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        listProps({
          rows: [rowFor(userMarker), rowFor(secondUserMarker)],
          reviewId: "review-1",
          editingId: "mark-2"
        })
      )
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      yield* play.expect(note).toHaveValue("Spacing")

      play.root.setProps(
        listProps({
          rows: [rowFor(secondUserMarker)],
          reviewId: "review-1",
          editingId: "mark-2"
        })
      )
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      const other = HtmlLocator.role("button", { name: "Edit mark 3" })
      yield* play.expect(other).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 3" })
      ).toBeEnabled()
      yield* play.click(other)

      play.root.setProps(
        listProps({
          rows: [],
          reviewId: "review-1",
          editingId: "mark-2"
        })
      )
      play.root.setProps(
        listProps({
          rows: [rowFor(secondUserMarker)],
          reviewId: "review-1",
          editingId: null
        })
      )
      yield* play.expect(
        HtmlLocator.role("button", { name: "Edit mark 3" })
      ).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 3" })
      ).toBeEnabled()
      yield* play.expect(Locator.tag("form")).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        PictureMarkListEvents.RequestedCancelEdit({ id: "mark-2" }),
        PictureMarkListEvents.RequestedEdit({ id: "mark-3" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("does not restore an open edit or its draft after Back", () => {
    const history = Router.memoryHistory("/marks")
    const appLayer = Router.memory({ routes: RestoreRoute, history }).pipe(
      Layer.provideMerge(TestHost.layer())
    )
    return Effect.gen(function*() {
      const router = yield* Router.Router
      const play = yield* HtmlPlay.make(RestoreHarness, {
        route: RestoreRoute.Marks()
      })
      const note = HtmlLocator.role("textbox", { name: "Text of mark 2" })
      const edit = HtmlLocator.role("button", { name: "Edit mark 2" })

      yield* play.click(edit)
      yield* play.type(note, "Half written note")
      yield* play.expect(note).toHaveValue("Half written note")

      yield* router.push(RestoreRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()
      yield* play.expect(Locator.tag("form")).toBeAbsent()

      yield* router.back
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(edit).toBeEnabled()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Delete mark 2" })
      ).toBeEnabled()
      yield* play.click(edit)
      yield* play.expect(note).toHaveValue("Spacing")
    }).pipe(Effect.scoped, Effect.provide(appLayer))
  })
})
