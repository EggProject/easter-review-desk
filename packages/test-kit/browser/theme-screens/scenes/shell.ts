import { expect, type Page } from "@playwright/test"
import { leave } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import { openReview, question, startDraft } from "../../review-flows/shell-navigation/review.ts"

export async function leaveDraft(page: Page) {
  await openReview(page, leave.review)
  await startDraft(page, leave.note)
  await page.getByRole("button", { name: "Döntések", exact: true }).click()
  await expect(question(page)).toHaveAccessibleDescription(leave.description)
  await expect(question(page).getByRole("button")).toHaveText(leave.buttons)
}

export async function refuseDecision(page: Page) {
  await openReview(page, leave.review)
  await page.route("**/api/reviews/*/decisions", (route) =>
    route.fulfill({ status: 409, json: { _tag: "Refused", reason: "status" } }))
  await page.getByRole("radio", { name: leave.option }).click()
  await page.getByRole("button", { name: "Elfogadom", exact: true }).click()
  const toast = page.locator('[data-slot="toast"]')
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expect(toast).toBeInViewport({ ratio: 1 })
}
