import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { catalogues } from "../../app-routes/decision-language.ts"
import { expect, type Page } from "@playwright/test"
import { firstDecision, firstRound, historyKey, secondRound, secondUploadAt } from "@easter-review-desk/test-fixtures/extension-flows/history"
import { seedDesk } from "@easter-review-desk/test-fixtures/extension-flows/uploads"
import { history, round } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/history"
import { postDecision, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { settledFrames } from "../../extension-flows/frames.ts"
import { centerBoundary } from "../../review-flows/ordinary-viewers/history.ts"
import { settle } from "../../review-flows/ordinary-viewers/scenes.ts"

interface Archive {
  readonly id: string
  readonly note: string
  readonly question: string
}

export async function imageArchive(url: string): Promise<Archive> {
  const first = round(0)
  const { reviewId } = await uploadReview(url, first.meta, first.files, history.uploadedAt[0])
  const option = first.meta.options?.find(({ label }) => label === history.option)
  if (!option) throw new Error("Missing first image decision option")
  const decision = await postDecision(url, reviewId, { outcome: "accepted", optionId: option.id, note: history.note }, history.decidedAt)
  const next = round(1, reviewId)
  expect(await uploadReview(url, next.meta, next.files, history.uploadedAt[1])).toEqual({ reviewId, round: 2 })
  return { id: decision.id, note: history.note, question: first.meta.question }
}

export async function htmlArchive(url: string): Promise<Archive> {
  const { ids, snapshot } = await seedDesk(url)
  const reviewId = ids.get(historyKey)
  const first = await firstRound(snapshot.reviews)
  const option = first.meta.options?.find(({ label }) => label === firstDecision.option)
  if (!reviewId || !option) throw new Error("Missing first HTML decision option")
  const decision = await postDecision(url, reviewId, { outcome: "accepted", optionId: option.id, note: firstDecision.note }, history.decidedAt)
  const next = secondRound(first, reviewId)
  expect(await uploadReview(url, next.meta, next.files, secondUploadAt)).toEqual({ reviewId, round: 2 })
  return { id: decision.id, note: firstDecision.note, question: first.meta.question }
}

export async function openArchive(page: Page, deskUrl: string, seed: Archive, language: Language = "hu") {
  const labels = catalogues[language].navigation.decision
  await page.goto(deskUrl + "/?screen=decisions")
  await page.getByRole("button", { name: labels.details.replace("{{id}}", seed.id), exact: true }).click()
  const sheet = page.getByRole("dialog", { name: labels.title })
  await sheet.getByRole("button", { name: labels.openItem, exact: true }).click()
  await expect(page.getByText(seed.question, { exact: true })).toBeVisible()
  await expect(page.getByText(seed.note, { exact: true })).toBeVisible()
}

export async function stackImages(page: Page, language: Language = "hu") {
  const labels = catalogues[language].editors.image
  await page.getByRole("group", { name: labels.view, exact: true }).getByRole("button", { name: labels.stack }).click()
  const images = page.getByTestId("image-shot")
  await expect(images).toHaveCount(2)
  await settle(page)
  await centerBoundary(page)
  await expect(images.first()).toBeInViewport()
  await expect(images.last()).toBeInViewport()
}

export async function stackFrames(page: Page, language: Language = "hu") {
  const labels = catalogues[language]
  await expect(page.getByText(labels.editors.html.extensionNeeded, { exact: true })).toBeVisible()
  await page.locator(`[aria-label="${labels.review.layout}"] [data-slot="toggle-group-item"]`).filter({ hasText: labels.review.stack }).click()
  const panes = page.getByTestId("html-panes")
  await expect(panes).toHaveAttribute("data-layout", "stack")
  await settledFrames(page, "fit", 2)
  await settle(page)
  const view = page.locator('[data-slot="scroll-area-viewport"]').filter({ has: panes }).last()
  const frames = page.locator("iframe")
  const upper = await frames.first().boundingBox()
  const lower = await frames.last().boundingBox()
  if (!upper || !lower) throw new Error("Missing archived HTML pane")
  await view.evaluate((element, boundary) => {
    element.scrollTop += boundary - (element.getBoundingClientRect().top + element.clientHeight / 2)
  }, (upper.y + upper.height + lower.y) / 2)
  await expect(frames.first()).toBeInViewport()
  await expect(frames.last()).toBeInViewport()
}
