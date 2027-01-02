import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { initialDecisionsFilter } from "@easter-review-desk/screen-decisions/decisions"
import { decisionRows } from "../src/browser/desk-decisions.ts"
import { expect, it } from "@effect/vitest"
import { DecisionDetail, DecisionResults } from "@easter-review-desk/http-contract/queries/shapes"
import { Schema } from "effect"
import { decisionComparison, deskComparison } from "../src/browser/desk-samples.ts"

it("links the decision list to the submitted option and archived note", () => {
  const { decisions } = Schema.decodeUnknownSync(DecisionResults)(deskComparison)
  const { decision, round } = Schema.decodeUnknownSync(DecisionDetail)(decisionComparison)
  expect(decisions.map(item => item.id)).toEqual([decision.id, "D-0002"])
  expect(round.options.find(option => option.id === decision.optionId)?.label).toBe(decision.optionLabel)
  expect(decision.note).toBe("Keep the summary visible")
  expect(decisions.map(item => item.outcome)).toEqual(["accepted-with-changes", "accepted"])
})

it.each(["hu", "en"] as const)("applies the text and outcome filters together in %s", async language => {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const text = { ...initialDecisionsFilter, query: "payment" }
  expect(decisionRows(translate, text).map(row => row.decision.id)).toEqual(["D-0001"])
  expect(decisionRows(translate, { ...text, outcome: "accepted" })).toEqual([])
  expect(decisionRows(translate, { ...text, issue: "absent" })).toEqual([])
})
