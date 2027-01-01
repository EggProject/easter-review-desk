import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import {
  DecisionChoice, DecisionLabel, DecisionNotes, FirstDecisionNote, decisionNoteLines, decisionReceipt,
} from "../src/decision-text.ts"

const sample: Decision = {
  id: "D-7", reviewId: "R-3", reviewTitle: "Preview", issueKey: "7", sessionId: "S-2",
  outcome: "rejected", optionLabel: "no-option", note: "First\r\nSecond", at: "2026-03-01T10:00:00Z",
}
const batch = {
  ok: 3, change: 2,
  notes: [
    { page: "Inbox", width: 360, mark: 2, text: "Title\nFooter" },
    { page: "Editor", width: 1280, text: "Spacing" },
  ],
}

const Notes = Html.component({
  name: "Notes",
  props: Schema.Struct({ lines: Schema.Array(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: h => h.div.children(DecisionNotes(h, h.props.lines)),
})

it.effect("uses the current choice, the no-option label and the original decision ID", () =>
  Effect.gen(function* () {
    const translations = yield* Effect.promise(() => createTranslations("hu"))
    const translate = translations.getFixedT("hu", "web")
    expect(DecisionLabel(sample, translate)).toBe("Egyik sem")
    expect(decisionReceipt(sample, translate)).toBe("D-7 · Egyik sem")
    expect(DecisionChoice({ ...sample, optionLabel: "" }, translate)).toBe("Egyik sem")
    expect(DecisionLabel({ ...sample, optionId: "a" }, translate)).toBe("no-option")
    expect(DecisionChoice({ ...sample, optionLabel: "A & B" }, translate)).toBe("A & B")
    expect(FirstDecisionNote(sample, translate)).toBe("First")
    expect(decisionNoteLines(sample, translate)).toEqual(["First\r\nSecond"])
  }))

it.effect("retains complete batch notes, page widths, mark numbers and localized counts", () =>
  Effect.gen(function* () {
    const translations = yield* Effect.promise(() => createTranslations("en"))
    const translate = translations.getFixedT("en", "web")
    const decision: Decision = { ...sample, optionLabel: "", batch }
    expect(decisionReceipt(decision, translate)).toBe("D-7 · 3 OK, 2 changes needed")
    expect(FirstDecisionNote(decision, translate)).toBe("Inbox, 360, mark 2: Title")
    const lines = decisionNoteLines(decision, translate)
    expect(lines).toEqual(["Inbox, 360, mark 2: Title\nFooter", "Editor, 1280: Spacing"])
    const scene = yield* HtmlScene.make(Notes, { lines })
    scene.expect(Locator.className("review-desk-decision-note")).toHaveCount(2)
      .expect(Locator.text("Editor, 1280: Spacing")).toExist()
    const hungarian = (yield* Effect.promise(() => createTranslations("hu"))).getFixedT("hu", "web")
    expect(FirstDecisionNote(decision, hungarian)).toBe("Inbox, 360, 2. jelölés: Title")
    expect(DecisionLabel(decision, hungarian)).toBe("3 rendben, 2 változtatás kell")
  }))

it.effect("truncates a multiline page before adding details and leaves empty notes absent", () =>
  Effect.gen(function* () {
    const translations = yield* Effect.promise(() => createTranslations("en"))
    const translate = translations.getFixedT("en", "web")
    const note = { page: "Page\r\nTwo", width: 1280, text: "line" }
    expect(FirstDecisionNote({ ...sample, batch: { ...batch, notes: [note] } }, translate)).toBe("Page")
    const empty = { ...sample, batch: { ...batch, notes: [] } }
    expect(FirstDecisionNote(empty, translate)).toBeNull()
    expect(decisionNoteLines(empty, translate)).toEqual([])
    expect(decisionNoteLines({}, translate)).toEqual([])
    const lines = decisionNoteLines({ note: "" }, translate)
    expect(lines).toEqual([])
    const scene = yield* HtmlScene.make(Notes, { lines })
    scene.expect(Locator.className("review-desk-decision-note")).toHaveCount(0)
  }))
