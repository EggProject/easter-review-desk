import { expect, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { seedDesk } from "../../../fixtures/prototype-parity/shell-navigation/decisions.ts"
import { footerButton } from "../../../goldens/prototype-parity/shell-navigation/queue.ts"
import { decisions as golden, overlayFooter, rectangles } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { readDeskReviews } from "../../app-routes/api.ts"
import { proveOverlayFooter } from "./footprint.ts"
import { compareScene, openReference, removeIssueTitles, report, type Scene } from "./scene.ts"
import { deskTest } from "../shared/service.ts"

const test = deskTest()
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
  reflow: removeIssueTitles,
}

const list: Scene = {
  ...tableScene,
  filename: "dontesek.png",
  rectangles: rectangles["dontesek.png"],
  masks: [footerButton],
  drive: openDecisions,
}

const detail: Scene = {
  ...tableScene,
  filename: "dontes-reszlet.png",
  rectangles: rectangles["dontes-reszlet.png"],
  masks: [overlayFooter.rectangle],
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

test("Döntések lists the eight sample decisions like the prototype", async ({ page, deskUrl }) => {
  await openReference(page)
  await openDecisions(page)
  const reference = await readRows(page)
  expect(reference.map(({ id }) => id)).toEqual(golden.order)
  const headings = await readHeadings(page)
  expect(headings).toEqual(golden.headings)
  const filtered = []
  for (const steps of golden.filters) {
    await filter(page, steps)
    filtered.push(await readFiltered(page))
  }
  expect(filtered).toEqual(golden.filters.map(({ expected }) => expected))

  const { savedId } = await seedDesk(deskUrl)
  await page.goto(deskUrl)
  await openDecisions(page)
  expect(await readHeadings(page)).toEqual(headings)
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

test("Döntések matches the prototype", async ({ page, browser, deskUrl }) => {
  const images = await compareScene(list, page, browser, async (product) => {
    await seedDesk(deskUrl)
    await product.goto(deskUrl)
  })
  expect(report(list, images).outside, "different pixels outside the footer button").toBe(0)
})

test("the first decision's detail matches the prototype and opens its archived round", async ({ page, browser, deskUrl }) => {
  let saved: ((key: string) => string) | undefined
  const images = await compareScene(detail, page, browser, async (product) => {
    saved = (await seedDesk(deskUrl)).savedId
    await product.goto(deskUrl)
  })
  await proveOverlayFooter(page, images.checking)
  const counts = report(detail, images)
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
  expect(reviews.find(({ title }) => title === golden.detail.title)?.id).toBe(saved?.("r-carousel"))
  await expect(panel).toBeHidden()
  await expect(page.getByRole("tab", { name: "Körök (1)", exact: true })).toBeVisible()
  await expect(page.getByRole("alert").filter({ hasText: golden.detail.note })).toContainText("Elutasítva")
  await expect(page.getByText(golden.detail.question, { exact: true })).toBeVisible()
  expect.soft(option, `the prototype's option label ${golden.detail.option}`).toBe(1)
  expect(counts.outside, "different pixels outside the footer button").toBe(0)
})
