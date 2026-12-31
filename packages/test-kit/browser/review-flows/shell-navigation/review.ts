import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { catalogues } from "../../app-routes/decision-language.ts"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { expect, type Page } from "@playwright/test"
import { readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { ready } from "./scene.ts"

export const title = (page: Page) => page.getByRole("heading", { level: 1 })
export const question = (page: Page) => page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
export const noteField = (page: Page, language: Language = "hu") => page.getByRole("textbox", { name: catalogues[language].editors.mark.note })
export const draft = (page: Page) => page.locator("[data-mark-draft]")

export const position = (page: Page, language: Language = "hu") => page.getByRole("navigation", { name: catalogues[language].review.queue }).locator("span")

export async function waitingReviews(url: string) {
  return (await readDeskReviews(url)).filter(({ status }) => status === "waiting-user")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
}

export async function activeReviewId(page: Page, url: string) {
  const waiting = await waitingReviews(url)
  const current = await position(page).innerText()
  const review = waiting.find((_, index) => current === `${String(index + 1)} / ${String(waiting.length)}`)
  if (!review) throw new Error(`Invalid waiting position ${current}`)
  await expect(title(page)).toHaveText(review.title)
  return review.id
}

// Opens a waiting item from the queue with its row and Enter, in the prototype and in the product alike.
export async function openReview(page: Page, name: string) {
  await ready(page)
  await page.locator('[id^="inbox-row-"]', { has: page.getByText(name, { exact: true }) }).click()
  await page.keyboard.press("Enter")
  await expect(title(page)).toHaveText(name)
}

export async function startDraft(page: Page, note: string, language: Language = "hu") {
  await page.getByRole("button", { name: catalogues[language].editors.mark.draw }).click()
  const box = await page.getByTestId("image-shot").last().boundingBox()
  if (!box) throw new Error("Missing image")
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4, { steps: flows.steps.review })
  await page.mouse.up()
  await expect(noteField(page, language)).toBeFocused()
  await noteField(page, language).fill(note)
  return readDraft(page, language)
}

export async function readDraft(page: Page, language: Language = "hu") {
  await expect(draft(page)).toBeVisible()
  return {
    title: await title(page).textContent(),
    note: await noteField(page, language).inputValue(),
    frame: await draft(page).boundingBox(),
  }
}

// Counts every opening of the discard question while an action runs.
export async function countQuestions(page: Page, action: () => Promise<void>) {
  const handle = await page.evaluateHandle(() => {
    const dialogs = new Set<Element>()
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue
          if (node.matches('[role="alertdialog"]')) dialogs.add(node)
          for (const dialog of node.querySelectorAll('[role="alertdialog"]')) dialogs.add(dialog)
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return { dialogs, observer }
  })
  return withRelease(async () => {
    await action()
    return handle.evaluate(({ dialogs }) => dialogs.size)
  }, () => withRelease(
    () => handle.evaluate(({ observer }) => { observer.disconnect() }),
    () => handle.dispose(),
  ))
}
