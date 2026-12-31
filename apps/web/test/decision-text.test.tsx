import { noOptionLabel, type Decision } from "@easter-review-desk/domain-schemas/decision"
import { fillDecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { testTranslations } from "@easter-review-desk/i18n/testing"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { DecisionChoice, DecisionLabel, DecisionNotes, decisionReceipt, FirstDecisionNote } from "../src/components/decisions/decision-text"
import { decisionLabel, decisionLabels, decisionNoteParts } from "@easter-review-desk/review-state/lib/decision-labels"
import { reduceDesk } from "@easter-review-desk/review-state/lib/desk-reducer"
import type { DeskState } from "@easter-review-desk/review-state/lib/types"
import { searchAll } from "@easter-review-desk/desk-navigation/lib/search/search-all"

const rejected: Decision = {
  id: "D-1", reviewId: "review", reviewTitle: "Title", issueKey: "issue", sessionId: "session",
  outcome: "rejected", optionLabel: noOptionLabel, note: "", at: "2026-01-01T00:00:00Z",
}
const frame = { page: "Admin, A: B", width: 1280, text: "rendben, {{n}}\nváltoztatás: {{count}}" }
const mark = { page: "Cart", width: 320, mark: 2, text: "jelölés {{ok}}" }

for (const language of ["hu", "en"] as const) {
  const hungarian = language === "hu"
  const noOption = hungarian ? "Egyik sem" : "None of these"
  const markedLine = hungarian ? "Cart, 320, 2. jelölés: jelölés {{ok}}" : "Cart, 320, mark 2: jelölés {{ok}}"

  it(`translates only a rejection without a selected option (${language})`, async () => {
    const translations = await testTranslations(language)
    const t = translations.getFixedT(null, "web")
    const labels = decisionLabels(translations, language)
    expect(renderToStaticMarkup(decisionReceipt(rejected))).toBe(`D-1 · ${noOption}`)
    expect(fillDecisionLabels(rejected, labels)).toEqual({ optionLabel: noOption, note: "" })
    const state = { reviews: [], decisions: [rejected] }
    expect(searchAll(state, noOption, t).decisions).toEqual([rejected])
    for (const query of [noOptionLabel, "option", hungarian ? "None of these" : "Egyik sem"]) {
      expect(searchAll(state, query, t).decisions).toEqual([])
    }
    for (const optionLabel of [noOptionLabel, "Egyik sem", "24 rendben, 2 változtatás kell"]) {
      const chosen = { ...rejected, optionId: "custom", optionLabel, note: "A\nB" }
      expect(decisionLabel(chosen, t)).toBe(optionLabel)
      expect(renderToStaticMarkup(<FirstDecisionNote decision={chosen} />)).toBe("A")
      expect(searchAll({ reviews: [], decisions: [chosen] }, optionLabel, t).decisions).toEqual([chosen])
    }
  })

  it.each(["accepted", "accepted-with-changes"] as const)(
    `shows the missing choice in the panel and receipt only for %s without options (${language})`,
    async outcome => {
      await testTranslations(language)
      const decision = { ...rejected, outcome, optionLabel: "", note: "A" }
      expect(renderToStaticMarkup(<DecisionChoice decision={decision} />)).toBe(noOption)
      expect(renderToStaticMarkup(decisionReceipt(decision))).toBe(`D-1 · ${noOption}`)
      expect(renderToStaticMarkup(<DecisionLabel decision={decision} />)).toBe("")
    },
  )

  for (const [ok, change, hungarianLabel, englishLabel] of [
    [26, 0, "26 rendben, 0 változtatás kell", "26 OK, 0 changes needed"],
    [25, 1, "25 rendben, 1 változtatás kell", "25 OK, 1 change needed"],
    [24, 2, "24 rendben, 2 változtatás kell", "24 OK, 2 changes needed"],
    [21, 5, "21 rendben, 5 változtatás kell", "21 OK, 5 changes needed"],
  ] as const) {
    it.each([false, true])(`matches the contract for ${String(change)} changes in ${language} (marked: %s)`, async marked => {
      const translations = await testTranslations(language)
      const t = translations.getFixedT(null, "web")
      const notes = [...(change ? [frame] : []), ...(marked ? [mark] : [])]
      const decision: Decision = {
        ...rejected, outcome: change ? "accepted-with-changes" : "accepted", optionLabel: "",
        batch: { ok, change, notes },
      }
      const optionLabel = decisionLabel(decision, t)
      const lines = notes.map(line => decisionNoteParts(line, t).join(""))
      expect(optionLabel).toBe(hungarian ? hungarianLabel : englishLabel)
      expect(lines).toEqual([
        ...(change ? ["Admin, A: B, 1280: rendben, {{n}}\nváltoztatás: {{count}}"] : []),
        ...(marked ? [markedLine] : []),
      ])
      expect(fillDecisionLabels(decision, decisionLabels(translations, language))).toEqual({
        optionLabel, note: lines.join("\n"),
      })
      expect(renderToStaticMarkup(decisionReceipt(decision))).toBe(`D-1 · ${optionLabel}`)
      const preview = change ? "Admin, A: B, 1280: rendben, {{n}}" : marked ? markedLine : ""
      expect(renderToStaticMarkup(<FirstDecisionNote decision={decision} />)).toBe(preview)
      const rendered = renderToStaticMarkup(<DecisionNotes source={decision} />)
      expect(Array.from(rendered.matchAll(/<p[^>]*>(.*?)<\/p>/gsu), match => match[1])).toEqual(lines)
      const state = { reviews: [], decisions: [decision] }
      expect(searchAll(state, optionLabel, t).decisions).toEqual([decision])
      expect(searchAll(state, hungarian ? englishLabel : hungarianLabel, t).decisions).toEqual([])
      const hits = searchAll(state, hungarian ? "320, 2. JELOLES" : "320, MARK 2", t).decisions
      expect(hits).toEqual(marked ? [decision] : [])
    })
  }
}

it.each([
  [{ ...mark, page: "Cart\r\nAddress" }, "Cart"],
  [{ ...mark, text: "First\r\nSecond" }, "Cart, 320, mark 2: First"],
] as const)("stops the batch preview at the first line break in %o", async (note, expected) => {
  await testTranslations("en")
  const batch = { ok: 0, change: 1, notes: [note] }
  const decision: Decision = { ...rejected, outcome: "accepted-with-changes", optionLabel: "", batch }
  expect(renderToStaticMarkup(<FirstDecisionNote decision={decision} />)).toBe(expected)
  const details = renderToStaticMarkup(<DecisionNotes source={decision} />)
  expect(details).toContain(`${note.page}, 320, mark 2: ${note.text}`)
})

it("copies the live batch to its own round and preserves prior notes", async () => {
  await testTranslations("en")
  const { reviewId, reviewTitle, issueKey, sessionId, at } = rejected
  const previous = { n: 1, at, summary: "", note: "Original", outcome: "rejected" } as const
  const current = { n: 2, at, summary: "" }
  const state: DeskState = {
    reviews: [{
      id: reviewId, kind: "batch", issueKey, sessionId, createdAt: at, title: reviewTitle, question: "",
      tags: [], page: "", status: "waiting-user", options: [], markers: [], comments: [],
      rounds: [previous, current],
      frames: [{
        id: "frame", page: mark.page,
        shot: { id: "shot", src: "", width: mark.width, measuredWidth: mark.width, height: 640, capturedAt: at, commit: "" },
      }],
    }],
    sessions: [], issues: [], decisions: [], submissions: [], screen: { name: "inbox" }, now: at,
  }
  const batch = { ok: 0, change: 1, notes: [mark] }
  const decision: Decision = { ...rejected, optionLabel: "", outcome: "accepted-with-changes", batch }
  const next = reduceDesk(state, { kind: "decision", decision })
  const rounds = next.reviews[0]?.rounds
  expect(rounds).toEqual([previous, { ...current, outcome: decision.outcome, note: "", batch }])
  expect(renderToStaticMarkup(<DecisionNotes source={rounds?.[1] ?? {}} />)).toContain("Cart, 320, mark 2: jelölés {{ok}}")
})
