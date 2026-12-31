import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { decisions as golden } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import * as prototype from "../../../goldens/review-flows/shell-navigation/prototype.ts"
import { readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { driveScene, type Scene } from "./scene.ts"
import { seededTest } from "../shared/service.ts"

const test = seededTest(seedDesk, queue.clock)
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const rows = (page: Page) => page.locator('section[aria-label="Döntések"] table tbody tr')
const sheet = (page: Page) => page.getByRole("dialog", { name: "Döntés részletei" })

async function openDecisions(page: Page) {
  await page.getByRole("button", { name: "Döntések", exact: true }).click()
  await expect(rows(page)).toHaveCount(golden.order.length)
}

async function readRows(page: Page) {
  return rows(page).evaluateAll((elements) => elements.map((row) => {
    const [id, outcome, title, issue, session, when, note] = [...row.querySelectorAll("td")].map((cell) => cell.innerText)
    return { id, outcome, title, issue, session, when, note }
  }))
}

async function readHeadings(page: Page) {
  return page.locator('section[aria-label="Döntések"] table thead th').allInnerTexts()
}

const tableScene = {
  sessions: (page: Page) => rows(page).locator("td:nth-child(5)"),
  artwork: (page: Page) => sheet(page).locator("img"),
}

const list: Scene = {
  ...tableScene,
  drive: openDecisions,
}

const detail: Scene = {
  ...tableScene,
  drive: async (page) => {
    await openDecisions(page)
    await rows(page).first().click()
    await expect(sheet(page)).toBeVisible()
    await expect(sheet(page).locator("img")).toHaveCount(1)
    await sheet(page).evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished)))
  },
}

async function filter(page: Page, steps: { query?: string; issue?: string; outcome?: string }) {
  if (steps.query !== undefined) await page.getByPlaceholder("Keresés a döntések között").fill(steps.query)
  if (steps.issue !== undefined) {
    await page.getByRole("combobox", { name: "Issue" }).click()
    await page.getByRole("option", { name: steps.issue }).click()
    await expect(page.getByRole("listbox")).toBeHidden()
  }
  if (steps.outcome !== undefined) await page.getByRole("group", { name: "Döntés eredménye" }).getByText(steps.outcome, { exact: true }).click()
}

async function readFiltered(page: Page) {
  await expect(page.locator('section[aria-label="Döntések"] [aria-busy="true"]')).toHaveCount(0)
  const empty = page.getByText("Nincs a keresésnek megfelelő döntés", { exact: true })
  return await empty.isVisible() ? [] : (await readRows(page)).map(({ id }) => id)
}

test("Döntések lists the eight sample decisions", async ({ page, deskUrl, seed }) => {
  const reference = prototype.decisionRows
  expect(reference.map(({ id }) => id)).toEqual(golden.order)
  const filtered = golden.filters.map(({ expected }) => expected)

  const { savedId } = seed
  await page.clock.setFixedTime(new Date(queue.clock))
  await page.goto(deskUrl)
  await openDecisions(page)
  expect(golden.headings[4]).toBe("Session")
  expect(await readHeadings(page)).toEqual(golden.headings.with(4, "Munkamenet"))
  const actual = await readRows(page)
  expect(actual.map(({ session }) => session)).toEqual(golden.sessions)
  const product = []
  for (const steps of golden.filters) {
    await filter(page, steps)
    product.push(await readFiltered(page))
  }
  expect.soft(product).toEqual(filtered)
  const reviews = await readDeskReviews(deskUrl)
  expect(reviews.find(({ title }) => title === actual[0]?.title)?.id).toBe(savedId("r-carousel"))
  expect(actual).toEqual(reference.map((row, index) => ({ ...row, session: golden.sessions[index] })))
})

test("Döntések shows the decision table", async ({ page, deskUrl }) => {
  await driveScene(list, page, deskUrl, "dontesek.png")
})

test("the first decision's detail opens its archived round", async ({ page, deskUrl, seed }) => {
  await driveScene(detail, page, deskUrl, "dontes-reszlet.png")
  const panel = sheet(page)
  await expect(panel.getByText("D-0008", { exact: true })).toBeVisible()
  await expect(panel.getByText(golden.detail.note, { exact: true })).toBeVisible()
  await expect(panel.getByText("Elutasítva", { exact: true })).toBeVisible()
  await expect(panel.getByText(golden.detail.question, { exact: true })).toBeVisible()
  await expect(panel.getByRole("heading", { name: golden.detail.title })).toBeVisible()
  const option = await panel.getByText(golden.detail.option, { exact: true }).count()
  const request = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/decisions/D-0008")
  await panel.getByRole("button", { name: "Tétel megnyitása" }).click()
  await request
  await expect(page.getByRole("heading", { level: 1, name: golden.detail.title, exact: true })).toBeVisible()
  const reviews = await readDeskReviews(deskUrl)
  expect(reviews.find(({ title }) => title === golden.detail.title)?.id).toBe(seed.savedId("r-carousel"))
  await expect(panel).toBeHidden()
  await expect(page.getByRole("tab", { name: "Körök (1)", exact: true })).toBeVisible()
  await expect(page.getByRole("alert").filter({ hasText: golden.detail.note })).toContainText("Elutasítva")
  await expect(page.getByText(golden.detail.question, { exact: true })).toBeVisible()
  expect.soft(option, `the prototype's option label ${golden.detail.option}`).toBe(1)
})
