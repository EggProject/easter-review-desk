import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import type { RedirectTarget } from "@easter-review-desk-mcp/contract/http/events/events"
import { uploadReview } from "../app-routes/api.ts"
import { textItem } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { expectCleanViewer, expectScreen, openDeskPage } from "../app-routes/reads.ts"

const test = deskTest()
const title = "Fizetési űrlap"
const evidence = new URL("../../../../docs/evidence/issue-281/", import.meta.url)

function dialog(page: Page) {
  return page.getByRole("alertdialog", { name: "Átirányítási kérés érkezett" })
}

async function redirect(deskUrl: string, target: typeof RedirectTarget.Type) {
  const response = await fetch(`${deskUrl}/api/events/redirect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(target),
  })
  expect(response.status, await response.text()).toBe(204)
}

test("asks on Decisions, keeps the filter on Stay, and opens the item on Open", async ({ page, deskUrl }) => {
  await openDeskPage(page, `${deskUrl}/?screen=decisions`)
  await expectScreen(page, "Döntések")
  const query = page.getByPlaceholder("Keresés a döntések között")
  await query.fill("Szűrés közben")
  const item = textItem({ title, question: "Megfelel az űrlap?" })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
  await redirect(deskUrl, { review_id: reviewId })

  const prompt = dialog(page)
  await expect(prompt).toHaveAccessibleDescription(`Az agent ide irányítana: ${title} (${reviewId}).`)
  await expectScreen(page, "Döntések")
  await mkdir(evidence, { recursive: true })
  await page.screenshot({
    path: fileURLToPath(new URL("item-confirmation.png", evidence)),
    animations: "disabled",
  })
  await prompt.getByRole("button", { name: "Maradok" }).click()
  await expect(prompt).toBeHidden()
  await expectScreen(page, "Döntések")
  await expect(query).toHaveValue("Szűrés közben")
  await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(0)

  await redirect(deskUrl, { review_id: reviewId })
  await prompt.getByRole("button", { name: "Megnyitom" }).click()
  await expect(prompt).toBeHidden()
  await expectCleanViewer(page, title)
})

test("guards an item redirect with a draft and shows requested screens in order", async ({ page, deskUrl }) => {
  const item = textItem({ title, question: "Megfelel az űrlap?" })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
  const secondTitle = "Szállítási űrlap"
  const secondItem = textItem({ title: secondTitle, question: "Megfelel a szállítási űrlap?" })
  const { reviewId: secondReviewId } = await uploadReview(deskUrl, secondItem.meta, secondItem.files)
  await openDeskPage(page, `${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  await expectCleanViewer(page, title)
  const note = page.getByLabel("Megjegyzés vagy kért változtatás")
  await note.fill("Félkész megjegyzés")
  const prompt = dialog(page)
  await redirect(deskUrl, { screen: "decisions" })
  await expect(prompt).toHaveAccessibleDescription("Az agent ide irányítana: Döntések.")
  await prompt.getByRole("button", { name: "Maradok" }).click()
  await expect(prompt).toBeHidden()
  await expectCleanViewer(page, title)
  await expect(note).toHaveValue("Félkész megjegyzés")

  const leavePrompt = page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
  await redirect(deskUrl, { review_id: secondReviewId })
  await expect(prompt).toHaveAccessibleDescription(`Az agent ide irányítana: ${secondTitle} (${secondReviewId}).`)
  await prompt.getByRole("button", { name: "Megnyitom" }).click()
  await expect(leavePrompt).toBeVisible()
  await expect(prompt).toBeHidden()
  await expect(note).toHaveValue("Félkész megjegyzés")
  await leavePrompt.getByRole("button", { name: "Eldobom" }).click()
  await expectCleanViewer(page, secondTitle)

  await note.fill("Félkész megjegyzés")
  await redirect(deskUrl, { screen: "decisions" })
  await redirect(deskUrl, { screen: "submissions" })
  await redirect(deskUrl, { screen: "inbox" })
  for (const screenName of ["Döntések", "Beküldések", "Várakozók"]) {
    await expect(prompt).toHaveAccessibleDescription(`Az agent ide irányítana: ${screenName}.`)
    await prompt.getByRole("button", { name: "Megnyitom" }).click()
    if (screenName === "Döntések") {
      await expect(leavePrompt).toBeVisible()
      await expect(prompt).toBeHidden()
      await expect(note).toHaveValue("Félkész megjegyzés")
      await leavePrompt.getByRole("button", { name: "Eldobom" }).click()
    }
    await expectScreen(page, screenName)
  }
  await expect(prompt).toBeHidden()
})
