import { describe, expect, it } from "@effect/vitest"
import type { MarkCardItem, MarkCardLabels } from "@easter-review-desk/extension-mark-card/mark-card"
import {
  SubmitFeedbackChoiceError,
  SubmitFeedbackStatus
} from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import type { SubmitFeedbackLabels } from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import type { TargetSelectLabels } from "@easter-review-desk/extension-target-select/target-select"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Panel, PanelEvents } from "../src/panel.ts"
import type {
  PanelChoices,
  PanelDraft,
  PanelDrawingError,
  PanelImages,
  PanelLabels,
  PanelMark,
  PanelProps,
  PanelTab
} from "../src/panel.ts"

const instructionsHu = {
  beforeKey:
    "Kattints egy elemre az oldalon, vagy húzz keretet egy terület köré. A rajzolást az ",
  key: "Esc",
  afterKey: " billentyűvel állíthatod le."
}

const instructionsEn = {
  beforeKey:
    "Click an element on the page or drag a box around an area. Press ",
  key: "Esc",
  afterKey: " to stop drawing."
}

const targetHu: TargetSelectLabels = {
  none: "Nincs megadva",
  unavailable:
    "Ez a cél már nem érhető el. Válassz másikat, vagy töröld a kiválasztást."
}

const targetEn: TargetSelectLabels = {
  none: "Not set",
  unavailable: "This target is no longer available. Choose another or clear the selection."
}

const submitHu: SubmitFeedbackLabels = {
  send: "Beküldés",
  sending: "Beküldés…",
  pending: "A beküldés folyamatban van.",
  capturing: "A jelölés képe készül…",
  addMark: "A beküldéshez adj hozzá legalább egy jelölést.",
  addServer: "A beküldéshez add meg a Desk szerver címét.",
  sent: "Beküldve",
  open: "Megnyitás a Deskben",
  settings: "Beállítások megnyitása",
  settingsFailed: "Nem sikerült megnyitni a beállításokat.",
  loading: "Betöltés"
}

const submitEn: SubmitFeedbackLabels = {
  send: "Submit",
  sending: "Submitting…",
  pending: "Submission in progress.",
  capturing: "Capturing the mark…",
  addMark: "Add at least one mark to submit.",
  addServer: "Enter the Desk server address to submit.",
  sent: "Submitted",
  open: "Open in Desk",
  settings: "Open settings",
  settingsFailed: "Could not open settings.",
  loading: "Loading"
}

const labelsHu: PanelLabels = {
  brand: "Review Desk",
  draw: "Jelölés rajzolása",
  restricted: "Ezen az oldalon a Chrome nem engedi a jelölést.",
  captureFailed: "Nem sikerült képet készíteni. Jelöld meg újra a területet.",
  reloadFailed: "Nem sikerült újratölteni az oldalt.",
  reloadHint: "Töltsd újra az oldalt a jelöléshez",
  reload: "Oldal újratöltése",
  empty: "Még nincs jelölés",
  enabled: "Rajzolás bekapcsolva",
  instructions: instructionsHu,
  start: {
    intro: "Kapcsold be a rajzolást. ",
    ...instructionsHu
  },
  assignment: "Mihez tartozik?",
  assignmentHint:
    "Nem kötelező. Üresen hagyva a „Nem hozzárendelt” csoportba kerül.",
  session: "Munkamenet",
  issue: "Feladat",
  target: targetHu,
  submit: submitHu
}

const labelsEn: PanelLabels = {
  brand: "Review Desk",
  draw: "Draw a mark",
  restricted: "Chrome does not allow marks on this page.",
  captureFailed: "Could not capture the image. Mark the area again.",
  reloadFailed: "Could not reload the page.",
  reloadHint: "Reload the page to add marks",
  reload: "Reload page",
  empty: "No marks yet",
  enabled: "Drawing on",
  instructions: instructionsEn,
  start: {
    intro: "Turn on drawing. ",
    ...instructionsEn
  },
  assignment: "What does this belong to?",
  assignmentHint:
    "Optional. Leave both fields blank to add this to the “Unassigned” group.",
  session: "Session",
  issue: "Issue",
  target: targetEn,
  submit: submitEn
}

const markLabelsHu = (position: number): MarkCardLabels => ({
  heading: `${String(position)}. jelölés`,
  color: `Az ${String(position)}. jelölés színe`,
  remove: `Az ${String(position)}. jelölés törlése`,
  image: `Az ${String(position)}. jelölés képe`,
  note: "Megjegyzés",
  red: "Piros",
  blue: "Kék",
  green: "Zöld",
  yellow: "Sárga",
  purple: "Lila"
})

const markLabelsEn = (position: number): MarkCardLabels => ({
  heading: `Mark ${String(position)}`,
  color: `Color of mark ${String(position)}`,
  remove: `Delete mark ${String(position)}`,
  image: `Image of mark ${String(position)}`,
  note: "Comment",
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  purple: "Purple"
})

const markItem = (position: number, id = `mark-${String(position)}`): MarkCardItem => ({
  mark: {
    id,
    kind: "area",
    x: 0.25,
    y: 0.5,
    w: 0.5,
    h: 0.25
  },
  dataUrl: "data:image/png;base64,AAAA",
  width: 640,
  height: 480,
  color: "blue",
  note: `Megjegyzés ${String(position)}`
})

const panelMark = (
  position: number,
  labels: (position: number) => MarkCardLabels = markLabelsHu,
  id = `mark-${String(position)}`
): PanelMark => ({
  item: markItem(position, id),
  labels: labels(position)
})

interface DraftOverrides {
  readonly marks?: ReadonlyArray<PanelMark>
  readonly sessionId?: string
  readonly issueKey?: string
  readonly picking?: boolean
  readonly changingMode?: boolean
  readonly needsReload?: boolean
  readonly drawingError?: PanelDrawingError
  readonly sending?: boolean
  readonly capturing?: boolean
  readonly status?: SubmitFeedbackStatus
}

const panelDraft = (overrides: DraftOverrides = {}): PanelDraft => {
  const base: PanelDraft = {
    marks: overrides.marks ?? [],
    sessionId: overrides.sessionId ?? "",
    issueKey: overrides.issueKey ?? "",
    picking: overrides.picking ?? false,
    changingMode: overrides.changingMode ?? false,
    needsReload: overrides.needsReload ?? false,
    sending: overrides.sending ?? false,
    capturing: overrides.capturing ?? false
  }
  return {
    ...base,
    ...(overrides.drawingError === undefined
      ? {}
      : { drawingError: overrides.drawingError }),
    ...(overrides.status === undefined ? {} : { status: overrides.status })
  }
}

const images: PanelImages = {
  logo: "/logo.svg",
  inverseLogo: "/logo-inverse.svg",
  mark: "/mark.svg"
}

const choices: PanelChoices = {
  sessions: ["session-1", "session-2"],
  issues: ["SHOP-1", "SHOP-2"]
}

interface PropsOverrides {
  readonly tab?: PanelTab | null
  readonly draft?: PanelDraft | null
  readonly choices?: PanelChoices
  readonly choicesError?: SubmitFeedbackChoiceError
  readonly settingsFailed?: boolean
  readonly images?: PanelImages
  readonly labels?: PanelLabels
}

const activeTab: PanelTab = {
  id: 7,
  url: "https://shop.example/cart",
  restricted: false
}

const props = (overrides: PropsOverrides = {}): PanelProps => {
  const tab = overrides.tab === undefined ? activeTab : overrides.tab
  const draft = overrides.draft === undefined ? panelDraft() : overrides.draft
  const base: PanelProps = {
    choices: overrides.choices ?? choices,
    settingsFailed: overrides.settingsFailed ?? false,
    images: overrides.images ?? images,
    labels: overrides.labels ?? labelsHu
  }
  return {
    ...base,
    ...(tab === null ? {} : { tab }),
    ...(draft === null ? {} : { draft }),
    ...(overrides.choicesError === undefined
      ? {}
      : { choicesError: overrides.choicesError })
  }
}

const drawPath =
  "M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z"
const checkPath = "M20 6 9 17l-5-5"
const reloadPath =
  "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"

describe("Panel", () => {
  it.effect("renders the header, drawing controls, empty state, assignment fields and submit feedback without a credential field", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlPlay.make(Panel, props())
      const heading = HtmlLocator.role("heading", {
        level: 1,
        name: labelsHu.brand
      })
      const draw = HtmlLocator.role("button", { name: labelsHu.draw })
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const submit = HtmlLocator.role("button", {
        name: labelsHu.submit.send
      })

      yield* scene.expect(Locator.attr("data-slot", "live-panel")).toHaveAttributes({
          class: "review-desk-panel",
          "data-tab-id": "7"
        })
      yield* scene.expect(Locator.attr("data-slot", "panel-header")).toHaveAttribute(
          "class",
          "review-desk-panel-header"
        )
      yield* scene.expect(heading).toHaveText(labelsHu.brand)
      yield* scene.expect(Locator.className("review-desk-panel-logo")).toHaveAttributes({
          viewBox: "0 0 128 128",
          fill: "none",
          "aria-hidden": "true"
        })
      yield* scene.expect(
          Locator.inside(
            Locator.className("review-desk-panel-logo"),
            Locator.tag("image")
          )
        ).toHaveAttributes({
          href: images.mark,
          width: "100%",
          height: "100%"
        })
      yield* scene.expect(Locator.className("review-desk-panel-url")).toHaveAttributes({
          title: activeTab.url ?? "",
          class: "review-desk-panel-url"
        })
      yield* scene.expect(Locator.className("review-desk-panel-url")).toHaveText(
          activeTab.url ?? ""
        )
      yield* scene.expect(draw).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button review-desk-panel-draw",
          "aria-pressed": "false",
          "aria-describedby": false
        })
      yield* scene.expect(draw).toBeEnabled()
      yield* scene.expect(Locator.inside(draw, Locator.tag("svg"))).toHaveAttributes({
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.75",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
          "data-icon": "inline-start"
        })
      yield* scene.expect(Locator.inside(draw, Locator.attr("d", drawPath))).toExist()
      yield* scene.expect(Locator.className("review-desk-panel-restricted")).toBeAbsent()
      yield* scene.expect(Locator.attr("data-slot", "alert")).toBeAbsent()
      yield* scene.expect(Locator.className("review-desk-panel-empty")).toExist()
      yield* scene.expect(
          Locator.inside(
            Locator.className("review-desk-panel-empty"),
            Locator.attr("data-slot", "empty-title")
          )
        ).toHaveText(labelsHu.empty)
      yield* scene.expect(Locator.attr("data-slot", "empty-description")).toHaveText(
          labelsHu.start.intro + labelsHu.start.beforeKey + labelsHu.start.key + labelsHu.start.afterKey
        )
      yield* scene.expect(Locator.attr("data-slot", "kbd")).toHaveAttributes({
          class: "review-desk-kbd"
        })
      yield* scene.expect(Locator.attr("data-slot", "kbd")).toHaveText(
          labelsHu.start.key
        )
      yield* scene.expect(Locator.className("review-desk-panel-scroll")).toExist()
      yield* scene.expect(Locator.attr("data-slot", "separator")).toExist()
      yield* scene.expect(Locator.attr("data-slot", "assignment")).toExist()
      yield* scene.expect(Locator.attr("data-slot", "field-set")).toExist()
      yield* scene.expect(Locator.attr("data-slot", "field-legend")).toHaveText(
          labelsHu.assignment
        )
      yield* scene.expect(Locator.attr("data-slot", "field-description")).toHaveText(
          labelsHu.assignmentHint
        )
      yield* scene.expect(session).toHaveAttributes({
          id: "session-select",
          type: "button",
          role: "combobox",
          "aria-expanded": "false"
        })
      yield* scene.expect(session).toBeEnabled()
      yield* scene.expect(issue).toHaveAttributes({
          id: "issue-select",
          type: "button",
          role: "combobox",
          "aria-expanded": "false"
        })
      yield* scene.expect(issue).toBeEnabled()
      yield* scene.expect(Locator.tag("footer")).toHaveAttributes({
          class: "review-desk-submit-feedback"
        })
      yield* scene.expect(submit).toBeDisabled()
      yield* scene.expect(Locator.attr("id", "submit-reason")).toHaveText(
          labelsHu.submit.addMark
        )
      yield* scene.expect(Locator.tag("input")).toHaveCount(0)
      yield* scene.expect(Locator.attr("type", "password")).toBeAbsent()
      yield* scene.expect(Locator.attr("name", "desk-key")).toBeAbsent()
      yield* scene.expect(Locator.text("API-kulcs")).toBeAbsent()
      yield* scene.expect(Locator.text("API key")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the picking state with the check icon and the stop shortcut in both languages", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlPlay.make(
        Panel,
        props({ draft: panelDraft({ picking: true }) })
      )
      const draw = HtmlLocator.role("button", { name: labelsHu.draw })

      yield* scene.expect(draw).toHaveAttributes({
          "aria-pressed": "true"
        })
      yield* scene.expect(Locator.inside(draw, Locator.attr("d", checkPath))).toExist()
      yield* scene.expect(Locator.inside(draw, Locator.attr("d", drawPath))).toBeAbsent()
      yield* scene.expect(Locator.attr("data-slot", "empty-title")).toHaveText(
          labelsHu.enabled
        )
      yield* scene.expect(Locator.attr("data-slot", "empty-description")).toHaveText(
          labelsHu.instructions.beforeKey +
            labelsHu.instructions.key +
            labelsHu.instructions.afterKey
        )

      const english = yield* HtmlPlay.make(
        Panel,
        props({
          labels: labelsEn,
          draft: panelDraft({ picking: true })
        })
      )
      yield* english.expect(Locator.attr("data-slot", "empty-title")).toHaveText(
          labelsEn.enabled
        )
      yield* english.expect(Locator.attr("data-slot", "empty-description")).toHaveText(
          labelsEn.instructions.beforeKey +
            labelsEn.instructions.key +
            labelsEn.instructions.afterKey
        )
      yield* english.expect(Locator.attr("data-slot", "kbd")).toHaveText(
          labelsEn.instructions.key
        )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables drawing and hides the empty state on a restricted page without an address", () =>
    Effect.gen(function*() {
      const restrictedTab: PanelTab = { id: 7, restricted: true }
      const scene = yield* HtmlPlay.make(
        Panel,
        props({ tab: restrictedTab })
      )
      const draw = HtmlLocator.role("button", { name: labelsHu.draw })

      yield* scene.expect(draw).toBeDisabled()
      yield* scene.expect(draw).toHaveAttribute("aria-describedby", "drawing-help")
      yield* scene.expect(Locator.className("review-desk-panel-restricted"))
        .toHaveAttributes({
          id: "drawing-help",
          class: "review-desk-panel-restricted"
        })
      yield* scene.expect(Locator.className("review-desk-panel-restricted")).toHaveText(
          labelsHu.restricted
        )
      yield* scene.expect(Locator.className("review-desk-panel-empty")).toBeAbsent()
      yield* scene.expect(Locator.className("review-desk-panel-url")).toBeAbsent()
      yield* scene.expect(Locator.attr("data-slot", "alert")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the reload hint, reload failure and capture failure with the reload action only when needed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Panel,
        props({ draft: panelDraft({ needsReload: true }) })
      )
      const draw = HtmlLocator.role("button", { name: labelsHu.draw })
      const alert = Locator.attr("data-slot", "alert")
      const reload = HtmlLocator.role("button", { name: labelsHu.reload })

      yield* play.expect(draw).toHaveAttribute(
        "aria-describedby",
        "drawing-help"
      )
      yield* play.expect(alert).toHaveAttributes({
        role: "alert",
        "data-variant": "warning",
        class: "review-desk-alert"
      })
      yield* play.expect(
        Locator.inside(alert, Locator.tag("circle"))
      ).toHaveAttributes({ cx: "12", cy: "12", r: "10" })
      yield* play.expect(
        Locator.inside(alert, Locator.attr("x2", "12.01"))
      ).toExist()
      yield* play
        .expect(Locator.className("review-desk-panel-warning-description"))
        .toHaveAttribute("id", "drawing-help")
      yield* play
        .expect(Locator.className("review-desk-panel-warning-description"))
        .toHaveText(labelsHu.reloadHint + labelsHu.reload)
      yield* play.expect(reload).toHaveAttributes({
        type: "button",
        "data-slot": "button",
        "data-variant": "outline",
        class: "review-desk-button review-desk-panel-reload"
      })
      yield* play.expect(Locator.inside(reload, Locator.tag("svg")))
        .toHaveAttributes({
          "aria-hidden": "true",
          "data-icon": "inline-start",
          "stroke-width": "1.75"
        })
      yield* play.expect(Locator.inside(reload, Locator.attr("d", reloadPath)))
        .toExist()
      yield* play.click(reload)
      expect(play.root.emitted).toStrictEqual([
        PanelEvents.RequestedReload()
      ])

      const capture = yield* HtmlPlay.make(
        Panel,
        props({ draft: panelDraft({ drawingError: "CaptureFailed" }) })
      )
      yield* capture.expect(draw).toHaveAttribute("aria-describedby", false)
      yield* capture.expect(
          Locator.className("review-desk-panel-warning-description")
        ).toHaveText(labelsHu.captureFailed)
      yield* capture.expect(HtmlLocator.role("button", { name: labelsHu.reload }))
        .toBeAbsent()

      const reloadFailed = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({
            needsReload: true,
            drawingError: "ReloadFailed"
          })
        })
      )
      yield* reloadFailed.expect(
          Locator.className("review-desk-panel-warning-description")
        ).toHaveText(labelsHu.reloadFailed + labelsHu.reload)
      yield* reloadFailed.expect(HtmlLocator.role("button", { name: labelsHu.reload }))
        .toExist()

      const reloadFailedOnly = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({ drawingError: "ReloadFailed" })
        })
      )
      yield* reloadFailedOnly.expect(
          Locator.className("review-desk-panel-warning-description")
        ).toHaveText(labelsHu.reloadFailed)
      yield* reloadFailedOnly.expect(HtmlLocator.role("button", { name: labelsHu.reload }))
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("renders every mark card with the labels of its position", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({
            marks: [panelMark(1), panelMark(2)]
          })
        })
      )
      const first = Locator.attr("data-mark-id", "mark-1")
      const second = Locator.attr("data-mark-id", "mark-2")

      yield* scene.expect(Locator.className("review-desk-panel-empty")).toBeAbsent()
      yield* scene.expect(Locator.attr("data-slot", "mark")).toHaveCount(2)
      yield* scene.expect(first).toHaveAttributes({
          class: "review-desk-mark-card",
          "data-slot": "mark",
          "data-mark-id": "mark-1",
          "data-mark-kind": "area"
        })
      yield* scene.expect(
          Locator.inside(
            first,
            HtmlLocator.role("heading", {
              level: 2,
              name: markLabelsHu(1).heading
            })
          )
        ).toHaveText(markLabelsHu(1).heading)
      yield* scene.expect(
          Locator.inside(
            first,
            HtmlLocator.role("combobox", { name: markLabelsHu(1).color })
          )
        ).toHaveAttributes({
          id: "color-mark-1",
          "aria-label": markLabelsHu(1).color
        })
      yield* scene.expect(
          Locator.inside(
            first,
            Locator.attr("data-slot", "field-label")
          )
        ).toHaveText(markLabelsHu(1).note)
      yield* scene.expect(
          Locator.inside(
            first,
            HtmlLocator.role("textbox", { name: markLabelsHu(1).note })
          )
        ).toHaveValue("Megjegyzés 1")
      yield* scene.expect(
          Locator.inside(
            first,
            HtmlLocator.role("button", { name: markLabelsHu(1).remove })
          )
        ).toExist()
      yield* scene.expect(
          Locator.inside(first, Locator.tag("img"))
        ).toHaveAttributes({
          alt: markLabelsHu(1).image
        })
      yield* scene.expect(
          Locator.inside(
            second,
            HtmlLocator.role("heading", {
              level: 2,
              name: markLabelsHu(2).heading
            })
          )
        ).toHaveText(markLabelsHu(2).heading)
      yield* scene.expect(
          Locator.inside(
            second,
            HtmlLocator.role("combobox", { name: markLabelsHu(2).color })
          )
        ).toHaveAttribute("id", "color-mark-2")
      yield* scene.expect(
          Locator.inside(
            second,
            HtmlLocator.role("textbox", { name: markLabelsHu(2).note })
          )
        ).toHaveValue("Megjegyzés 2")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports drawing, mark, target, submit and settings intents as typed events", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({ marks: [panelMark(1)] })
        })
      )
      const draw = HtmlLocator.role("button", { name: labelsHu.draw })
      const color = HtmlLocator.role("combobox", {
        name: markLabelsHu(1).color
      })
      const note = HtmlLocator.role("textbox", {
        name: markLabelsHu(1).note
      })
      const remove = HtmlLocator.role("button", {
        name: markLabelsHu(1).remove
      })
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const submit = HtmlLocator.role("button", {
        name: labelsHu.submit.send
      })

      yield* play.click(draw)
      yield* play.click(color)
      yield* play.click(
        HtmlLocator.role("option", { name: markLabelsHu(1).green })
      )
      const editedNote = "Új megjegyzés"
      yield* play.type(note, editedNote)
      yield* play.click(remove)
      yield* play.click(session)
      yield* play.click(
        HtmlLocator.role("option", { name: "session-1" })
      )
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-1" }))
      yield* play.click(submit)
      expect(play.root.emitted).toStrictEqual([
        PanelEvents.RequestedTogglePicking(),
        PanelEvents.RequestedColorChange({ id: "mark-1", color: "green" }),
        PanelEvents.RequestedNoteChange({
          id: "mark-1",
          note: editedNote
        }),
        PanelEvents.RequestedRemove({ id: "mark-1" }),
        PanelEvents.RequestedSessionChange({ sessionId: "session-1" }),
        PanelEvents.RequestedIssueChange({ issueKey: "SHOP-1" }),
        PanelEvents.RequestedSubmit()
      ])

      const settingsPlay = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({ marks: [panelMark(1)] }),
          choicesError: SubmitFeedbackChoiceError.MissingDeskAddress({
            message: "Még nincs beállítva a Desk szerver címe"
          })
        })
      )
      yield* settingsPlay.click(
        HtmlLocator.role("button", { name: labelsHu.submit.settings })
      )
      expect(settingsPlay.root.emitted).toStrictEqual([
        PanelEvents.RequestedOpenSettings()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables the drawing, mark, target and submit controls while sending or changing the drawing mode", () =>
    Effect.gen(function*() {
      const sending = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({ marks: [panelMark(1)], sending: true })
        })
      )
      const draw = HtmlLocator.role("button", { name: labelsHu.draw })
      const color = HtmlLocator.role("combobox", {
        name: markLabelsHu(1).color
      })
      const note = HtmlLocator.role("textbox", {
        name: markLabelsHu(1).note
      })
      const remove = HtmlLocator.role("button", {
        name: markLabelsHu(1).remove
      })
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const submitting = HtmlLocator.role("button", {
        name: labelsHu.submit.sending
      })

      yield* sending.expect(draw).toBeDisabled()
      yield* sending.expect(color).toBeDisabled()
      yield* sending.expect(note).toBeDisabled()
      yield* sending.expect(remove).toBeDisabled()
      yield* sending.expect(session).toBeDisabled()
      yield* sending.expect(issue).toBeDisabled()
      yield* sending.expect(submitting).toBeDisabled()
      yield* sending.expect(Locator.attr("id", "submit-reason")).toHaveText(
        labelsHu.submit.pending
      )
      yield* sending.expect(session).toHaveAttribute("aria-expanded", "false")
      expect(sending.root.emitted).toStrictEqual([])

      const changingMode = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({
            marks: [panelMark(1)],
            changingMode: true
          })
        })
      )
      yield* changingMode.expect(draw).toBeDisabled()
      yield* changingMode.expect(remove).toBeEnabled()
      yield* changingMode.expect(session).toBeEnabled()
      yield* changingMode.expect(
        HtmlLocator.role("button", { name: labelsHu.submit.send })
      ).toBeEnabled()

      const noTab = yield* HtmlPlay.make(
        Panel,
        props({ tab: null, draft: null })
      )
      yield* noTab.expect(draw).toBeDisabled()
      yield* noTab.expect(
          HtmlLocator.role("combobox", { name: labelsHu.session })
        ).toBeDisabled()
      yield* noTab.expect(
          HtmlLocator.role("combobox", { name: labelsHu.issue })
        ).toBeDisabled()
      yield* noTab.expect(
          HtmlLocator.role("button", { name: labelsHu.submit.send })
        ).toBeDisabled()
      yield* noTab.expect(Locator.attr("id", "submit-reason")).toHaveText(
          labelsHu.submit.addMark
        )
      yield* noTab.expect(Locator.className("review-desk-panel-empty")).toBeAbsent()
      yield* noTab.expect(Locator.className("review-desk-panel-url")).toBeAbsent()
      yield* noTab.expect(Locator.attr("data-tab-id")).toBeAbsent()

      const capturing = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({
            marks: [panelMark(1)],
            capturing: true
          })
        })
      )
      yield* capturing.expect(
          HtmlLocator.role("button", { name: labelsHu.submit.send })
        ).toBeDisabled()
      yield* capturing.expect(Locator.attr("id", "submit-reason")).toHaveText(
          labelsHu.submit.capturing
        )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("passes the choice error, settings failure and submission status to the feedback", () =>
    Effect.gen(function*() {
      const settingsPlay = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({ marks: [panelMark(1)] }),
          choicesError: SubmitFeedbackChoiceError.MissingDeskAddress({
            message: "Még nincs beállítva a Desk szerver címe"
          }),
          settingsFailed: true
        })
      )
      const choicesAlert = Locator.attr("data-choices-status", "error")
      const settings = HtmlLocator.role("button", {
        name: labelsHu.submit.settings
      })

      yield* settingsPlay.expect(choicesAlert).toHaveAttributes({
        role: "alert",
        "data-variant": "danger"
      })
      yield* settingsPlay.expect(choicesAlert).toHaveText(
        "Még nincs beállítva a Desk szerver címe" +
          labelsHu.submit.settings +
          labelsHu.submit.settingsFailed
      )
      yield* settingsPlay.expect(settings).toExist()
      yield* settingsPlay.expect(
        HtmlLocator.role("button", { name: labelsHu.submit.send })
      ).toBeDisabled()

      const failure = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({
            marks: [panelMark(1)],
            status: SubmitFeedbackStatus.Error({
              message: "A beküldés nem mentődött (HTTP 500)."
            })
          }),
          choicesError: SubmitFeedbackChoiceError.Failure({
            message: "A Desk szerver nem érhető el."
          })
        })
      )
      yield* failure.expect(Locator.attr("data-choices-status", "error")).toHaveText(
          "A Desk szerver nem érhető el."
        )
      yield* failure.expect(settings).toBeAbsent()
      yield* failure.expect(Locator.attr("data-submit-status", "error")).toHaveText(
          "A beküldés nem mentődött (HTTP 500)."
        )

      const success = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({
            marks: [panelMark(1)],
            status: SubmitFeedbackStatus.Success({
              submissionsUrl: "https://desk.example.com/submissions/1"
            })
          })
        })
      )
      yield* success.expect(Locator.attr("data-submit-status", "success"))
        .toHaveAttributes({
          role: "status"
        })
      yield* success.expect(
          Locator.inside(
            Locator.attr("data-submit-status", "success"),
            Locator.tag("a")
          )
        ).toHaveAttributes({
          href: "https://desk.example.com/submissions/1",
          target: "_blank",
          rel: "noopener noreferrer"
        })
      yield* success.expect(
          Locator.inside(
            Locator.attr("data-submit-status", "success"),
            Locator.tag("a")
          )
        ).toHaveText(labelsHu.submit.open)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates the panel, empty state and mark card labels when the caller changes language", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Panel,
        props({
          draft: panelDraft({ marks: [panelMark(1)] })
        })
      )

      yield* play
        .expect(HtmlLocator.role("heading", { level: 1, name: labelsHu.brand }))
        .toHaveText(labelsHu.brand)
      yield* play
        .expect(HtmlLocator.role("button", { name: labelsHu.draw }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            level: 2,
            name: markLabelsHu(1).heading
          })
        )
        .toHaveText(markLabelsHu(1).heading)
      yield* play
        .expect(
          HtmlLocator.role("combobox", { name: markLabelsHu(1).color })
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            Locator.attr("data-mark-id", "mark-1"),
            Locator.attr("data-slot", "field-label")
          )
        )
        .toHaveText(markLabelsHu(1).note)
      yield* play
        .expect(
          HtmlLocator.role("button", { name: markLabelsHu(1).remove })
        )
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "field-legend"))
        .toHaveText(labelsHu.assignment)
      yield* play
        .expect(HtmlLocator.role("combobox", { name: labelsHu.session }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("combobox", { name: labelsHu.issue }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: labelsHu.submit.send })
        )
        .toExist()

      play.root.setProps(
        props({
          labels: labelsEn,
          draft: panelDraft({
            marks: [panelMark(1, markLabelsEn)]
          })
        })
      )
      yield* play
        .expect(HtmlLocator.role("button", { name: labelsEn.draw }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            level: 2,
            name: markLabelsEn(1).heading
          })
        )
        .toHaveText(markLabelsEn(1).heading)
      const englishColor = HtmlLocator.role("combobox", {
        name: markLabelsEn(1).color
      })
      yield* play.expect(englishColor).toExist()
      yield* play.click(englishColor)
      yield* play.expect(
        HtmlLocator.role("option", { name: markLabelsEn(1).green })
      ).toExist()
      yield* play.keydown(
        HtmlLocator.role("option", { name: markLabelsEn(1).green }),
        "Escape"
      )
      yield* play
        .expect(
          Locator.inside(
            Locator.attr("data-mark-id", "mark-1"),
            Locator.attr("data-slot", "field-label")
          )
        )
        .toHaveText(markLabelsEn(1).note)
      yield* play
        .expect(
          HtmlLocator.role("textbox", { name: markLabelsEn(1).note })
        )
        .toHaveValue("Megjegyzés 1")
      yield* play
        .expect(
          HtmlLocator.role("button", { name: markLabelsEn(1).remove })
        )
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "field-legend"))
        .toHaveText(labelsEn.assignment)
      yield* play
        .expect(Locator.attr("data-slot", "field-description"))
        .toHaveText(labelsEn.assignmentHint)
      yield* play
        .expect(HtmlLocator.role("combobox", { name: labelsEn.session }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("combobox", { name: labelsEn.issue }))
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            HtmlLocator.role("combobox", { name: labelsEn.session }),
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText(labelsEn.target.none)
      yield* play
        .expect(
          HtmlLocator.role("button", { name: labelsEn.submit.send })
        )
        .toExist()
      expect(play.root.emitted).toStrictEqual([])

      const emptyEnglish = yield* HtmlPlay.make(
        Panel,
        props({ labels: labelsEn })
      )
      yield* emptyEnglish.expect(Locator.attr("data-slot", "empty-title")).toHaveText(
          labelsEn.empty
        )
      yield* emptyEnglish.expect(Locator.attr("data-slot", "empty-description")).toHaveText(
          labelsEn.start.intro + labelsEn.start.beforeKey +
            labelsEn.start.key +
            labelsEn.start.afterKey
        )
      yield* emptyEnglish.expect(Locator.attr("data-slot", "kbd")).toHaveText(
          labelsEn.start.key
        )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
