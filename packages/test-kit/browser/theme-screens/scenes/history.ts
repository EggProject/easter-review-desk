import { expect, type Page } from "@playwright/test"
import { firstDecision, firstRound, historyKey, secondRound, secondUploadAt } from "../../../fixtures/extension-flows/history.ts"
import { seedDesk } from "../../../fixtures/extension-flows/uploads.ts"
import { history, round } from "../../../fixtures/review-flows/ordinary-viewers/history.ts"
import { postDecision, uploadReview } from "../../app-routes/api.ts"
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

export async function openArchive(page: Page, deskUrl: string, seed: Archive) {
  await page.goto(deskUrl + "/?screen=decisions")
  await page.getByRole("button", { name: seed.id + " részletei", exact: true }).click()
  const sheet = page.getByRole("dialog", { name: "Döntés részletei" })
  await sheet.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  await expect(page.getByText(seed.question, { exact: true })).toBeVisible()
  await expect(page.getByText(seed.note, { exact: true })).toBeVisible()
}

export async function stackImages(page: Page) {
  await page.getByRole("group", { name: "Nézet", exact: true }).getByRole("button", { name: "Egymás alatt" }).click()
  const images = page.getByTestId("image-shot")
  await expect(images).toHaveCount(2)
  await settle(page)
  await centerBoundary(page)
  await expect(images.first()).toBeInViewport()
  await expect(images.last()).toBeInViewport()
}

export async function stackFrames(page: Page) {
  await expect(page.getByText("A jelöléshez bővítmény kell", { exact: true })).toBeVisible()
  await page.locator('[aria-label="A két oldal elrendezése"] [data-slot="toggle-group-item"]').filter({ hasText: "Egymás alatt" }).click()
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
