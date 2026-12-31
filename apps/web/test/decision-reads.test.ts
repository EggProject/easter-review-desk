import { encodeDecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { testTranslations } from "@easter-review-desk/i18n/testing"
import { afterEach, expect, it, vi } from "vitest"
import { searchDecisions } from "@easter-review-desk/review-state/components/decisions/decision-reads"
import { decisionLabels } from "@easter-review-desk/review-state/lib/decision-labels"

afterEach(() => {
  vi.unstubAllGlobals()
})

it("sends the active catalogue after the text while keeping the other decision filters", async () => {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ decisions: [] })))
  vi.stubGlobal("fetch", fetch)
  const translations = await testTranslations("hu")
  const { signal } = new AbortController()
  for (const language of ["hu", "en"] as const) {
    await translations.changeLanguage(language)
    const labels = decisionLabels(translations, translations.language)
    const summary = "{{ok}} rendben, {{count}} változtatás kell"
    expect(labels).toEqual(language === "hu" ? {
      language, noOption: "Egyik sem", batch: { one: summary, other: summary }, mark: "{{n}}. jelölés",
    } : {
      language, noOption: "None of these", mark: "mark {{n}}",
      batch: { one: "{{ok}} OK, {{count}} change needed", other: "{{ok}} OK, {{count}} changes needed" },
    })
    await searchDecisions({ text: "A & B", issue: "ISSUE-1", outcome: "rejected", labels }, signal)
    const expected = new URLSearchParams({
      text: "A & B", labels: encodeDecisionLabels(labels), issue: "ISSUE-1", outcome: "rejected",
    })
    expect(fetch).toHaveBeenLastCalledWith(`${queriesRoutes.searchDecisions}?${expected.toString()}`, { signal })
  }
})
