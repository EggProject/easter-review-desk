import { Decision, noOptionLabel } from "@easter-review-desk/domain-schemas/decision"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { expect, type APIRequestContext, type Page } from "@playwright/test"
import { Schema } from "effect"
import { decodeSavedDecision, readDecisionDetail, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { acceptOption, batchItem, textItem } from "./fixtures.ts"
import { catalogues } from "./decision-language.ts"

const decodeDecision = Schema.decodeUnknownSync(Decision)
const title = "Admin"
const question = "Módosítsuk?"
const frameNote = "Admin, A: {{count}}\nMásodik sor."
const markNote = "A keret: {{n}}."
const lastNote = "Termékfotó, {{ok}}."

async function saveThroughPanel(page: Page, path: string, button: string): Promise<unknown> {
  const [response] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === path),
    page.getByRole("button", { name: button, exact: true }).click(),
  ])
  expect(response.status(), await response.text()).toBe(200)
  return response.json()
}

async function prepareBatch(request: APIRequestContext, deskUrl: string, change: 0 | 1 | 2) {
  const { meta, files } = await batchItem({ title, question })
  const region = { frameId: "frame-01", x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
  const { reviewId } = await uploadReview(deskUrl, {
    ...meta, markers: [{ ...region, author: "agent", n: 1, note: "Kép" }],
  }, files)
  const path = (template: string) => template.replace(":reviewId", encodeURIComponent(reviewId))
  if (change) {
    const data = { ...region, kind: "batch", author: "user", note: markNote } satisfies SaveMarkRequest
    const response = await request.post(deskUrl + path(reviewsRoutes.saveMark), { data })
    expect(response.status(), await response.text()).toBe(200)
  }
  for (const [index, frameId] of ["frame-01", "frame-02"].entries()) {
    const data = index < change ? { verdict: "change", note: index === 0 ? frameNote : lastNote } : { verdict: "ok" }
    const response = await request.patch(deskUrl + path(reviewsRoutes.setFrameResult).replace(":frameId", frameId), { data })
    expect(response.status(), await response.text()).toBe(200)
  }
  const first = { page: "Vezérlőpult", width: 390 }
  const notes = [
    ...(change ? [{ ...first, text: frameNote }, { ...first, mark: 2, text: markNote }] : []),
    ...(change === 2 ? [{ page: "Termékek", width: 390, text: lastNote }] : []),
  ]
  return {
    reviewId,
    async save(page: Page, language: Language) {
      const button = catalogues[language].editors.batch.finish
      const decision = decodeDecision(await saveThroughPanel(page, path(reviewsRoutes.finishBatch), button))
      expect(decision).toMatchObject({
        reviewId, outcome: change ? "accepted-with-changes" : "accepted", optionLabel: "", note: "",
      })
      expect(decision.batch).toStrictEqual({ ok: 2 - change, change, notes })
      return decision
    },
  }
}

type Scenario = "rejected" | "chosen" | 0 | 1 | 2

export async function prepareDecision(request: APIRequestContext, deskUrl: string, scenario: Scenario) {
  if (typeof scenario === "number") return prepareBatch(request, deskUrl, scenario)
  const chosen = scenario === "chosen"
  const option = { ...acceptOption, label: "Egyik sem" }
  const item = textItem({ title, question, choices: [chosen ? option : acceptOption] })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
  return {
    reviewId,
    async save(page: Page, language: Language) {
      const note = "Megjegyzés: {{n}}"
      const labels = catalogues[language].decision
      if (chosen) {
        const name = `${option.label} ${labels.recommended}`
        await page.getByRole("radio", { name, exact: true }).click()
      }
      await page.getByLabel(labels.comment, { exact: true }).fill(note)
      const path = reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(reviewId))
      const saved = decodeSavedDecision(await saveThroughPanel(page, path, chosen ? labels.accept : labels.reject))
      expect(saved).toStrictEqual({
        id: saved.id, reviewId, outcome: chosen ? "accepted" : "rejected",
        optionLabel: chosen ? option.label : noOptionLabel, note,
      })
      const { decision } = await readDecisionDetail(deskUrl, saved.id)
      expect(decision).toMatchObject(saved)
      expect(decision.optionId).toBe(chosen ? option.id : undefined)
      return decision
    },
  }
}
