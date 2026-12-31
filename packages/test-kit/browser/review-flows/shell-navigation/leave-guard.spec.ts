import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { leave } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import { readDeskReviews, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { activeReviewId, position, countQuestions, draft, noteField, openReview, question, readDraft, startDraft, title } from "./review.ts"
import { seededTest } from "../shared/service.ts"

const test = seededTest(seedDesk, queue.clock)
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const palette = (page: Page) => page.getByRole("dialog", { name: "Keresés" })
const paletteField = (page: Page) => palette(page).getByPlaceholder("Keresés...")
const decisionButtons = (page: Page) => leave.decisionButtons.map((name) => page.getByRole("button", { name, exact: true }))
const commentField = (page: Page) => page.getByRole("textbox", { name: "Új megjegyzés az egész tételhez" })
const decisionNote = (page: Page) => page.getByRole("textbox", { name: "Megjegyzés vagy kért változtatás" })

async function expectQuestion(page: Page) {
  await expect(question(page)).toBeVisible()
  await expect(question(page)).toHaveAccessibleDescription(leave.description)
  await expect(question(page).getByRole("button")).toHaveText(leave.buttons)
}

async function searchFor(page: Page, name: string) {
  await page.keyboard.press("Control+k")
  await expect(paletteField(page)).toBeFocused()
  await paletteField(page).fill(name)
  await page.keyboard.press("Enter")
}

async function userMarks(url: string, id: string) {
  return (await readDeskReviews(url)).find((review) => review.id === id)?.markers.filter(({ author }) => author === "user")
}

for (const route of ["sidebar", "arrival link", "palette", "back", "[", "]"] as const) {
  test(`${route}: leaving a half-drawn mark asks, keeps the draft on Maradok and leaves unsaved on Eldobom`, async ({ page, deskUrl, seed }) => {
    const priceId = seed.savedId("r-price")
    await page.goto(deskUrl)
    let sent = false
    async function navigate() {
      switch (route) {
        case "sidebar": return page.getByRole("button", { name: "Döntések", exact: true }).click()
        case "back": return page.getByRole("button", { name: "Vissza", exact: true }).click()
        case "palette": return searchFor(page, leave.paletteTarget)
        case "arrival link": {
          if (!sent) {
            await uploadReview(deskUrl, { ...seed.arrival.meta, title: leave.arrival }, seed.arrival.files)
            sent = true
          }
          const toast = page.locator('[data-slot="toast"], [role="dialog"], [role="status"], li', {
            hasText: "Új tétel érkezett",
          }).filter({ hasText: leave.arrival }).last()
          return toast.getByRole("button", { name: "Megnyitás" }).click()
        }
        default:
          await title(page).click()
          return page.keyboard.press(route)
      }
    }
    await openReview(page, leave.review)
    const from = (await position(page).textContent()) ?? ""
    const before = await startDraft(page, leave.note)
    await navigate()
    await expectQuestion(page)
    if (route === "palette") {
      await question(page).getByRole("button", { name: "Maradok" }).click()
      await expect(paletteField(page)).toBeFocused()
      await page.keyboard.press("Control+k")
      await expect(palette(page)).toBeHidden()
      await expect(noteField(page)).toBeFocused()
    } else {
      await question(page).getByRole("button", { name: "Maradok" }).click()
    }
    await expect(question(page)).toBeHidden()
    expect(await activeReviewId(page, deskUrl), route).toBe(priceId)
    expect(await readDraft(page), route).toEqual(before)
    await navigate()
    await expectQuestion(page)
    await question(page).getByRole("button", { name: "Eldobom" }).click()
    switch (route) {
      case "sidebar": await expect(page.locator('section[aria-label="Döntések"]')).toBeVisible(); break
      case "arrival link": await expect(title(page)).toHaveText(leave.arrival); break
      case "palette": await expect(title(page)).toHaveText(leave.paletteTarget); break
      case "back": await expect(page.locator('section[aria-label="Várakozók"]')).toBeVisible(); break
      default: {
        const [index, total] = from.split(" / ")
        await expect(position(page)).toHaveText(`${String(Number(index) + (route === "[" ? -1 : 1))} / ${total ?? ""}`)
      }
    }
    expect(await userMarks(deskUrl, priceId), route).toEqual([])
    await page.locator('[data-slot="sidebar"]').getByRole("button", { name: "Várakozók", exact: true }).click()
  })
}

test("choosing the current item again asks nothing and keeps the draft", async ({ page, deskUrl, seed }) => {
  const { savedId } = seed
  await page.goto(deskUrl)
  await openReview(page, leave.review)
  const before = await startDraft(page, leave.note)
  expect(await activeReviewId(page, deskUrl)).toBe(savedId("r-price"))
  const same = await countQuestions(page, async () => {
    await searchFor(page, leave.review)
    await expect(palette(page)).toBeHidden()
  })
  expect(same).toBe(0)
  expect(await activeReviewId(page, deskUrl)).toBe(savedId("r-price"))
  expect(await readDraft(page)).toEqual(before)
  await expect(draft(page)).toBeVisible()
  const other = await countQuestions(page, async () => {
    await searchFor(page, leave.paletteTarget)
    await expectQuestion(page)
  })
  expect(other).toBe(1)
})

test("a mark draft locks the decision, a note or comment draft locks nothing but still asks", async ({ page, deskUrl }) => {
  await page.goto(deskUrl)
  await openReview(page, leave.review)
  await decisionNote(page).fill(leave.decisionNote)
  await page.getByRole("radio", { name: leave.option }).click()
  for (const button of decisionButtons(page)) await expect(button).toBeEnabled()
  await startDraft(page, leave.note)
  for (const group of ["Szélesség", "Nézet"]) {
    const buttons = page.getByTestId("image-toolbar").getByRole("group", { name: group, exact: true }).getByRole("button")
    await expect(buttons.first()).toBeVisible()
    for (const button of await buttons.all()) await expect(button).toBeDisabled()
  }
  for (const button of decisionButtons(page)) await expect(button).toBeDisabled()
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  await expect(page.getByRole("tab", { name: /^Megjegyzések/ })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("tab", { name: "Döntés", exact: true }).click()
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(draft(page)).toHaveCount(0)
  for (const button of decisionButtons(page)) await expect(button).toBeEnabled()

  await page.getByRole("button", { name: "Döntések", exact: true }).click()
  await expectQuestion(page)
  await question(page).getByRole("button", { name: "Maradok" }).click()
  await page.getByRole("tab", { name: /^Körök/ }).click()
  await expect(page.getByRole("tab", { name: /^Körök/ })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("tab", { name: "Döntés", exact: true }).click()
  await expect(decisionNote(page)).toHaveValue(leave.decisionNote)
  for (const button of decisionButtons(page)) await expect(button).toBeEnabled()
  await page.getByRole("button", { name: "Döntések", exact: true }).click()
  await question(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(page.locator('section[aria-label="Döntések"]')).toBeVisible()

  await page.locator('[data-slot="sidebar"]').getByRole("button", { name: "Várakozók", exact: true }).click()
  await openReview(page, leave.review)
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  await commentField(page).fill(leave.comment)
  await page.getByRole("button", { name: "Döntések", exact: true }).click()
  await expectQuestion(page)
  await question(page).getByRole("button", { name: "Maradok" }).click()
  await expect(commentField(page)).toHaveValue(leave.comment)
  await expect(page.getByRole("button", { name: "Küldés", exact: true })).toBeEnabled()
  await page.getByRole("tab", { name: /^Körök/ }).click()
  await expect(page.getByRole("tab", { name: /^Körök/ })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  await expect(commentField(page)).toHaveValue(leave.comment)
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await question(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(page.locator('section[aria-label="Várakozók"]')).toBeVisible()
  await expect(title(page)).toHaveCount(0)
})
