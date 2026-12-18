import { expect, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { seedDesk } from "../../../fixtures/prototype-parity/shell-navigation/decisions.ts"
import { deskUploads } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import { leave } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { readDeskReviews, uploadReview } from "../../app-routes/api.ts"
import { activeReviewId, position, countQuestions, draft, noteField, openReview, question, readDraft, startDraft, title } from "./review.ts"
import { deskTest } from "../shared/service.ts"

const test = deskTest()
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

interface Route {
  readonly name: string
  readonly go: (page: Page) => Promise<void>
  readonly arrived: (page: Page, from: string) => Promise<void>
}

test("every way off a half-drawn mark asks, keeps the draft on Maradok and leaves unsaved on Eldobom", async ({ page, deskUrl }) => {
  const { savedId, snapshot } = await seedDesk(deskUrl)
  const priceId = savedId("r-price")
  await page.goto(deskUrl)
  let arrivalTitle = ""
  const routes: Route[] = [
    {
      name: "sidebar",
      go: async (page) => { await page.getByRole("button", { name: "Döntések", exact: true }).click() },
      arrived: async (page) => { await expect(page.locator('section[aria-label="Döntések"]')).toBeVisible() },
    },
    {
      name: "arrival link",
      go: async (page) => {
        if (arrivalTitle === "") {
          arrivalTitle = leave.arrival
          const sample = (await deskUploads(snapshot.reviews)).find(({ review }) => review.id === "r-menu")
          if (!sample) throw new Error("Missing r-menu sample")
          await uploadReview(deskUrl, { ...sample.meta, title: arrivalTitle }, sample.files)
        }
        const toast = page.locator('[data-slot="toast"], [role="dialog"], [role="status"], li', { hasText: "Új tétel érkezett" }).filter({ hasText: arrivalTitle }).last()
        await toast.getByRole("button", { name: "Megnyitás" }).click()
      },
      arrived: async (page) => { await expect(title(page)).toHaveText(arrivalTitle) },
    },
    {
      name: "palette",
      go: async (page) => { await searchFor(page, leave.paletteTarget) },
      arrived: async (page) => { await expect(title(page)).toHaveText(leave.paletteTarget) },
    },
    {
      name: "back",
      go: async (page) => { await page.getByRole("button", { name: "Vissza", exact: true }).click() },
      arrived: async (page) => { await expect(page.locator('section[aria-label="Várakozók"]')).toBeVisible() },
    },
    ...(["[", "]"] as const).map((key) => ({
      name: key,
      go: async (page: Page) => {
        await title(page).click()
        await page.keyboard.press(key)
      },
      arrived: async (page: Page, from: string) => {
        const [index] = from.split(" / ").map(Number)
        await expect(position(page)).toHaveText(`${String((index ?? 0) + (key === "[" ? -1 : 1))} / ${from.split(" / ")[1] ?? ""}`)
      },
    })),
  ]
  for (const route of routes) {
    await openReview(page, leave.review)
    const from = (await position(page).textContent()) ?? ""
    const before = await startDraft(page, leave.note)
    await route.go(page)
    await expectQuestion(page)
    if (route.name === "palette") {
      await question(page).getByRole("button", { name: "Maradok" }).click()
      await expect(paletteField(page)).toBeFocused()
      await page.keyboard.press("Control+k")
      await expect(palette(page)).toBeHidden()
      await expect(noteField(page)).toBeFocused()
    } else {
      await question(page).getByRole("button", { name: "Maradok" }).click()
    }
    await expect(question(page)).toBeHidden()
    expect(await activeReviewId(page, deskUrl), route.name).toBe(priceId)
    expect(await readDraft(page), route.name).toEqual(before)
    await route.go(page)
    await expectQuestion(page)
    await question(page).getByRole("button", { name: "Eldobom" }).click()
    await route.arrived(page, from)
    expect(await userMarks(deskUrl, priceId), route.name).toEqual([])
    await page.locator('[data-slot="sidebar"]').getByRole("button", { name: "Várakozók", exact: true }).click()
  }
})

test("choosing the current item again asks nothing and keeps the draft", async ({ page, deskUrl }) => {
  const { savedId } = await seedDesk(deskUrl)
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
  await seedDesk(deskUrl)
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
