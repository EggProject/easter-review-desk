import { expect, type Response } from "@playwright/test"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import english from "@easter-review-desk/translation-catalogues/locales/en/web.json" with { type: "json" }
import hungarian from "@easter-review-desk/translation-catalogues/locales/hu/web.json" with { type: "json" }

export const catalogues = { hu: hungarian, en: english }

export function expectSearchLabels(response: Pick<Response, "url">, language: Language) {
  const { batch, noOption } = catalogues[language].decision
  const query = new URL(response.url()).searchParams
  expect(query.keys().next().value).toBe("text")
  expect(query.getAll("labels")).toHaveLength(1)
  expect(JSON.parse(query.get("labels") ?? "null")).toStrictEqual({
    language, noOption, mark: batch.mark, batch: { one: batch.summary_one, other: batch.summary_other },
  })
}

export async function expectSearchResult(
  response: Pick<Response, "url" | "status" | "json">, decision: Decision, language: Language, matches: boolean,
) {
  expect(response.status()).toBe(200)
  expectSearchLabels(response, language)
  const { label, lines } = expectedDecision(decision, language)
  const { id, outcome, reviewTitle, at } = decision
  expect(await response.json()).toStrictEqual({
    decisions: matches ? [{ id, outcome, reviewTitle, at, optionLabel: label, note: lines.join("\n") }] : [],
  })
}

// Independent expected text for the two-picture fixture, including the singular form.
export function expectedDecision(decision: Decision, language: Language) {
  const { batch, optionId } = decision
  if (!batch) {
    const label = optionId ? "Egyik sem" : catalogues[language].decision.noOption
    return { label, lines: [decision.note], queries: [label] }
  }
  const summaries = {
    hu: ["2 rendben, 0 változtatás kell", "1 rendben, 1 változtatás kell", "0 rendben, 2 változtatás kell"],
    en: ["2 OK, 0 changes needed", "1 OK, 1 change needed", "0 OK, 2 changes needed"],
  }
  const label = summaries[language][batch.change]
  if (!label) throw new Error("Unknown number of changed pictures")
  const mark = language === "hu" ? "2. jelölés" : "mark 2"
  const summary = language === "hu" ? "változtatás kell" : batch.change === 1 ? "change needed" : "changes needed"
  const lines = batch.notes.map(line => {
    const prefix = `${line.page}, ${String(line.width)}`
    return line.mark === undefined ? `${prefix}: ${line.text}` : `${prefix}, ${mark}: ${line.text}`
  })
  return { label, lines, queries: batch.change ? [summary, mark] : [summary] }
}
