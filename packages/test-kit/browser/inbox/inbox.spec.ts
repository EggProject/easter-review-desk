import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Locator, Page } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"
import type { StartedService } from "../../src/browser/service.ts"
import { buildWeb } from "../app-shell/bundle.ts"
import {
  ALL_BY_ISSUE_OLDEST,
  EXPECTED_REVIEWS,
  INSTANT,
  ISSUE_SHOP_101_OLDEST,
  KIND_SINGLE_AND_TEXT_NEWEST,
  KIND_SINGLE_AND_TEXT_OLDEST,
  SESSION_W22_BY_ISSUE_OLDEST,
  SESSION_W27_BY_ISSUE_OLDEST,
  SIDEBAR_COUNTS,
  WAITING_AGENT_BY_ISSUE_OLDEST,
  WAITING_BY_ISSUE_NEWEST,
  WAITING_BY_ISSUE_OLDEST,
  WAITING_BY_KIND_NEWEST,
  WAITING_BY_KIND_OLDEST,
  WAITING_BY_NONE_OLDEST,
  WAITING_BY_SESSION_NEWEST,
  WAITING_BY_SESSION_OLDEST,
  type ExpectedList,
  type ExpectedReview,
} from "./expectations.ts"
import { readCheckoutWidthShot } from "./fixture.ts"
import {
  LIST_SELECTOR,
  PREVIEW_SELECTOR,
  readBreadcrumbPage,
  readFilterChips,
  readGroupHeadings,
  readPreview,
  readRow,
  readRowIds,
  readSearchValue,
  readSelectedId,
  readSidebar,
  searchHasFocus,
} from "./read.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-38/", import.meta.url)
)
const instantFile = new URL("../../fixtures/prototype/instant.txt", import.meta.url)

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  return typeof entries.find(([key]) => key === "url")?.[1] === "string"
}

let service: StartedService | undefined
let deskUrl = ""
let instant = ""

test.beforeAll(async () => {
  buildWeb()
  service = await startService("packages/test-kit/browser/inbox/serve.ts")
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  deskUrl = service.line.url
  instant = (await readFile(instantFile, "utf8")).trim()
  expect(instant).toBe(INSTANT)
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openDesk(page: Page, options?: { readonly empty?: boolean }): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1400, height: 900 })
  if (options?.empty) {
    await page.context().addCookies([{ name: "inbox-store", value: "empty", url: deskUrl }])
  }
  await page.clock.install({ time: instant })
  await page.goto(deskUrl)
  if (options?.empty) {
    await page.waitForSelector(`${LIST_SELECTOR} [data-slot="empty-title"]`)
  } else {
    await page.waitForSelector(`${LIST_SELECTOR} [data-slot="item-title"]`)
  }
}

function expectedReview(id: string): ExpectedReview {
  const expected = EXPECTED_REVIEWS[id]
  if (expected === undefined) throw new Error(`no pinned expectation for ${id}`)
  return expected
}

async function expectList(page: Page, expected: ExpectedList): Promise<void> {
  await expect.poll(async () => readRowIds(page)).toEqual([...expected.ids])
  await expect.poll(async () => readGroupHeadings(page)).toEqual([...expected.headings])
}

async function expectSelected(page: Page, id: string): Promise<void> {
  await expect.poll(async () => readSelectedId(page)).toBe(id)
}

function expectOpenButton(preview: Awaited<ReturnType<typeof readPreview>>): void {
  expect(preview.openButton).toMatchObject({
    slot: "button",
    visible: true,
    filled: true,
    hasKbd: true,
    kbdSlot: "kbd",
    kbdTag: "kbd",
    kbdVisible: true,
    arrowText: "⏎",
    arrowVisible: true,
    enterText: "Enter",
  })
  expect(preview.openButton.enterClass).toContain("sr-only")
}

async function expectPreview(page: Page, id: string): Promise<void> {
  const expected = expectedReview(id)
  await expect.poll(async () => (await readPreview(page)).title).toBe(expected.title)
  const preview = await readPreview(page)
  expect(preview.question).toBe(expected.question)
  expect(preview.badges).toEqual([...expected.badges])
  const issueKey = expected.badges[1] ?? ""
  const sessionId = expected.badges[2] ?? ""
  expect(preview.issueFilterLabel).toBe(`Szűrés erre az issue-ra: ${issueKey}`)
  expect(preview.sessionFilterLabel).toBe(`Szűrés erre a sessionre: ${sessionId}`)
  expect(preview.images.map(({ src, alt }) => ({ src, alt }))).toEqual([...expected.images])
  expect(preview.images.every((image) => image.visible && image.naturalWidth > 0)).toBe(true)
  expect(preview.options).toEqual([...expected.options])
  expect(preview.comment).toEqual(expected.comment)
  expectOpenButton(preview)
}

async function expectRow(page: Page, id: string): Promise<void> {
  const expected = expectedReview(id)
  const row = await readRow(page, id)
  expect(row.title).toBe(expected.title)
  expect(row.question).toBe(expected.question)
  expect(row.badges).toEqual([...expected.badges])
  expect(row.images.map(({ src }) => src)).toEqual(expected.images.map(({ src }) => src))
  expect(row.images.every((image) => image.alt === "" && image.naturalWidth > 0)).toBe(true)
}

async function stepKey(page: Page, key: string, expectedId: string): Promise<void> {
  await page.keyboard.press(key)
  await expectSelected(page, expectedId)
  await expectPreview(page, expectedId)
  const row = await readRow(page, expectedId)
  expect(row.selected).toBe(true)
}

function toggleItem(page: Page, groupLabel: string, itemLabel: string): Locator {
  return page
    .locator(`${LIST_SELECTOR} [aria-label="${groupLabel}"] [data-slot="toggle-group-item"]`)
    .filter({ hasText: itemLabel })
}

async function clickToggle(page: Page, groupLabel: string, itemLabel: string): Promise<void> {
  await toggleItem(page, groupLabel, itemLabel).click()
}

async function selectKinds(page: Page, labels: readonly string[]): Promise<void> {
  for (const label of labels) {
    const item = page
      .locator('[data-slot="dropdown-menu-checkbox-item"]')
      .filter({ hasText: label })
    if (!(await item.isVisible())) {
      await page.locator('[data-slot="dropdown-menu-trigger"]').click()
    }
    await expect(item).toBeVisible()
    await item.click()
  }
  if ((await page.locator('[data-slot="dropdown-menu-content"]').count()) > 0) {
    await page.keyboard.press("Escape")
  }
  await expect(page.locator('[data-slot="dropdown-menu-content"]')).toHaveCount(0)
}

function sidebarIssueButton(page: Page, key: string): Locator {
  return page.locator('[data-sidebar="menu-button"]').filter({ hasText: key }).first()
}

async function capture(page: Page, name: string): Promise<void> {
  await page.addStyleTag({
    content: "* { transition-duration: 0s !important; animation-duration: 0s !important; }",
  })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.screenshot({ path: join(evidenceFolder, name) })
}

test("orders only the waiting-user rows by issue, oldest first, with matching sidebar counts", async ({
  page,
}) => {
  await openDesk(page)
  await expectList(page, WAITING_BY_ISSUE_OLDEST)
  for (const hidden of ["r-list-skeleton", "r-checkout3", "r-price-size"]) {
    await expect(page.locator(`#inbox-row-${hidden}`)).toHaveCount(0)
  }
  const sidebar = await readSidebar(page)
  expect(sidebar.headerLines).toContain("2 session küld tételt")
  expect(sidebar.entries).toEqual([...SIDEBAR_COUNTS])
  await expectSelected(page, "r-checkout1")
  await expectPreview(page, "r-checkout1")
  await expectRow(page, "r-checkout1")
  await capture(page, "inbox-groups.png")
})

test("groups the same identifiers by issue, session and kind and orders by oldest or newest", async ({
  page,
}) => {
  await openDesk(page)
  await expectList(page, WAITING_BY_ISSUE_OLDEST)

  await clickToggle(page, "Csoportosítás", "Session")
  await expectList(page, WAITING_BY_SESSION_OLDEST)
  await clickToggle(page, "Csoportosítás", "Fajta")
  await expectList(page, WAITING_BY_KIND_OLDEST)
  await clickToggle(page, "Csoportosítás", "Nincs")
  await expectList(page, WAITING_BY_NONE_OLDEST)
  await clickToggle(page, "Csoportosítás", "Issue")
  await expectList(page, WAITING_BY_ISSUE_OLDEST)

  await clickToggle(page, "Rendezés", "Legújabb")
  await expectList(page, WAITING_BY_ISSUE_NEWEST)
  await clickToggle(page, "Csoportosítás", "Session")
  await expectList(page, WAITING_BY_SESSION_NEWEST)
  await clickToggle(page, "Csoportosítás", "Fajta")
  await expectList(page, WAITING_BY_KIND_NEWEST)

  await clickToggle(page, "Rendezés", "Legrégebb óta vár")
  await expectList(page, WAITING_BY_KIND_OLDEST)
  await clickToggle(page, "Csoportosítás", "Issue")
  await expectList(page, WAITING_BY_ISSUE_OLDEST)
})

test("filters by waiting party and session and toggles the active issue", async ({ page }) => {
  await openDesk(page)

  await clickToggle(page, "Kire vár", "Az agentre vár")
  await expectList(page, WAITING_AGENT_BY_ISSUE_OLDEST)
  await expectSelected(page, "r-list-skeleton")
  await expectPreview(page, "r-list-skeleton")
  await expectRow(page, "r-list-skeleton")

  await clickToggle(page, "Kire vár", "Mind")
  await expectList(page, ALL_BY_ISSUE_OLDEST)
  await clickToggle(page, "Kire vár", "Rád vár")
  await expectList(page, WAITING_BY_ISSUE_OLDEST)

  await expectSelected(page, "r-checkout1")
  await page.getByRole("button", { name: "Szűrés erre a sessionre: s-w22", exact: true }).click()
  await expectList(page, SESSION_W22_BY_ISSUE_OLDEST)
  expect(await readFilterChips(page)).toEqual({ session: "s-w22" })
  await page.getByRole("button", { name: "Sessionszűrő törlése", exact: true }).click()
  await expectList(page, WAITING_BY_ISSUE_OLDEST)
  expect(await readFilterChips(page)).toEqual({})

  await page.locator("#inbox-row-r-price").click()
  await expectSelected(page, "r-price")
  await expectPreview(page, "r-price")
  await page.getByRole("button", { name: "Szűrés erre a sessionre: s-w27", exact: true }).click()
  await expectList(page, SESSION_W27_BY_ISSUE_OLDEST)
  expect(await readFilterChips(page)).toEqual({ session: "s-w27" })
  await page.getByRole("button", { name: "Sessionszűrő törlése", exact: true }).click()
  await expectList(page, WAITING_BY_ISSUE_OLDEST)
  expect(await readFilterChips(page)).toEqual({})

  const issueButton = sidebarIssueButton(page, "SHOP-101")
  await issueButton.click()
  await expectList(page, ISSUE_SHOP_101_OLDEST)
  expect(await readFilterChips(page)).toEqual({ issue: "SHOP-101" })
  await issueButton.click()
  await expectList(page, WAITING_BY_ISSUE_OLDEST)
  expect(await readFilterChips(page)).toEqual({})
})

test("searches title, question, page name, issue key and tag and keeps exactly the matching row", async ({
  page,
}) => {
  await openDesk(page)
  const queries = [
    { query: "helye", row: "r-price" },
    { query: "alján", row: "r-price" },
    { query: "navigáció", row: "r-menu" },
    { query: "SHOP-101", row: "r-price" },
    { query: "sürgős", row: "r-text" },
  ] as const
  for (const { query, row } of queries) {
    await page.locator("#inbox-query").fill(query)
    await expect.poll(async () => readRowIds(page)).toEqual([row])
    await expectPreview(page, row)
    await expectRow(page, row)
    await page.locator("#inbox-query").fill("")
    await expectList(page, WAITING_BY_ISSUE_OLDEST)
  }

  await page.locator("#inbox-query").fill("nincsilyen")
  await expect.poll(async () => readRowIds(page)).toEqual([])
  await expect(page.locator('[data-slot="empty-title"]')).toHaveText(
    "Nincs a szűrésnek megfelelő tétel"
  )
  await expect(page.getByRole("button", { name: "Szűrők törlése", exact: true })).toBeVisible()
})

// The prototype checkout title folds Pénztár to the same ar substring as Ár, so the s-w27
// session filter keeps r-price and the two non-matching controls in view for the accent check.
test("finds Ár by ar and AR beside two non-matching controls in the s-w27 session", async ({
  page,
}) => {
  await openDesk(page)
  await page.locator("#inbox-row-r-price").click()
  await expectSelected(page, "r-price")
  await page.getByRole("button", { name: "Szűrés erre a sessionre: s-w27", exact: true }).click()
  await expectList(page, SESSION_W27_BY_ISSUE_OLDEST)
  expect(await readRowIds(page)).toEqual(["r-price", "r-text", "r-menu"])

  for (const query of ["ar", "AR"]) {
    await page.locator("#inbox-query").fill(query)
    await expect.poll(async () => readRowIds(page)).toEqual(["r-price"])
    await expectPreview(page, "r-price")
    await expectRow(page, "r-price")
  }
})

test("resets from a non-matching filter to the starting order and focuses the search field", async ({
  page,
}) => {
  await openDesk(page)
  await page.locator("#inbox-row-r-text").click()
  await expectSelected(page, "r-text")
  await page.getByRole("button", { name: "Szűrés erre a sessionre: s-w27", exact: true }).click()
  await expectList(page, SESSION_W27_BY_ISSUE_OLDEST)

  await page.locator("#inbox-query").fill("nincsilyen")
  await expect.poll(async () => readRowIds(page)).toEqual([])
  await expect(page.locator('[data-slot="empty-title"]')).toHaveText(
    "Nincs a szűrésnek megfelelő tétel"
  )
  const resetButton = page.getByRole("button", { name: "Szűrők törlése", exact: true })
  await expect(resetButton).toBeVisible()
  await resetButton.click()

  await expectList(page, WAITING_BY_ISSUE_OLDEST)
  expect(await readSearchValue(page)).toBe("")
  expect(await readFilterChips(page)).toEqual({})
  expect(await searchHasFocus(page)).toBe(true)
})

test("shows the empty-store message when no review is stored", async ({ page }) => {
  await openDesk(page, { empty: true })
  await expect(page.locator(`${LIST_SELECTOR} [data-slot="empty-title"]`)).toHaveText(
    "Nincs rád váró tétel"
  )
  await expect(page.locator(`${LIST_SELECTOR} [id^="inbox-row-"]`)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Szűrők törlése", exact: true })).toHaveCount(0)
  const sidebar = await readSidebar(page)
  expect(sidebar.headerLines).toContain("0 session küld tételt")
  expect(sidebar.entries).toEqual([
    { label: "Várakozók", count: "0" },
    { label: "Döntések", count: null },
    { label: "Beküldések", count: null },
  ])
})

test("steps the selection and preview with J, K and the arrow keys before opening", async ({
  page,
}) => {
  await openDesk(page)
  await expectSelected(page, "r-checkout1")
  await expectPreview(page, "r-checkout1")

  await stepKey(page, "j", "r-text")
  await stepKey(page, "ArrowDown", "r-menu")
  await stepKey(page, "ArrowDown", "r-price")
  await page.keyboard.press("ArrowDown")
  await expectSelected(page, "r-price")
  await expectPreview(page, "r-price")
  await stepKey(page, "k", "r-menu")
  await stepKey(page, "ArrowUp", "r-text")
  await stepKey(page, "ArrowUp", "r-checkout1")
  await page.keyboard.press("k")
  await expectSelected(page, "r-checkout1")
  await expectPreview(page, "r-checkout1")

  await stepKey(page, "j", "r-text")
  await stepKey(page, "ArrowDown", "r-menu")
  await stepKey(page, "ArrowDown", "r-price")
  await expect(page.locator(LIST_SELECTOR)).toBeVisible()
  await page.keyboard.press("Enter")
  await expect.poll(async () => readBreadcrumbPage(page)).toBe(expectedReview("r-price").title)
  await expect(page.locator(LIST_SELECTOR)).toHaveCount(0)
  await expect(page.locator(PREVIEW_SELECTOR)).toHaveCount(0)
})

test("reads the saved price row, selects it on click and opens it on double click", async ({
  page,
}) => {
  await openDesk(page)
  const expected = expectedReview("r-price")
  await expectRow(page, "r-price")
  const row = await readRow(page, "r-price")
  expect(row.title).toBe(expected.title)
  expect(row.question).toBe(expected.question)

  await page.locator("#inbox-row-r-text").click()
  await expectSelected(page, "r-text")
  await expectPreview(page, "r-text")

  await page.locator("#inbox-row-r-price").click()
  await expectSelected(page, "r-price")
  await expectPreview(page, "r-price")
  await expect(page.locator(LIST_SELECTOR)).toBeVisible()
  await expect(page.locator(PREVIEW_SELECTOR)).toBeVisible()
  expect(await readBreadcrumbPage(page)).toBe("Várakozók")

  await page.locator("#inbox-row-r-price").dblclick()
  await expect.poll(async () => readBreadcrumbPage(page)).toBe(expected.title)
  await expect(page.locator(LIST_SELECTOR)).toHaveCount(0)
})

test("shows the filled Megnyitás button with a visible Kbd indicator", async ({ page }) => {
  await openDesk(page)
  await page.locator("#inbox-row-r-price").click()
  await expectSelected(page, "r-price")
  await expectPreview(page, "r-price")

  const button = page.locator(`${PREVIEW_SELECTOR} button[data-slot="button"]`)
  await expect(button).toBeVisible()
  await expect(button).toHaveAccessibleName(/Megnyitás\s+Enter/)
  const kbd = button.locator('kbd[data-slot="kbd"]')
  await expect(kbd).toBeVisible()
  await expect(kbd.locator('span[aria-hidden="true"]')).toHaveText("⏎")
  await expect(kbd.locator('span[aria-hidden="true"]')).toBeVisible()
  await expect(kbd.locator("span.sr-only")).toHaveText("Enter")
  await button.scrollIntoViewIfNeeded()
  await expect(button).toBeInViewport()
  await capture(page, "inbox-enter.png")
})

test("filters by selected kinds and keeps selection and preview on the same item after sorting", async ({
  page,
}) => {
  await openDesk(page)
  await selectKinds(page, ["Egy kép", "Szöveg"])
  await expectList(page, KIND_SINGLE_AND_TEXT_OLDEST)

  await page.locator("#inbox-row-r-menu").click()
  await expectSelected(page, "r-menu")
  await expectPreview(page, "r-menu")
  await clickToggle(page, "Rendezés", "Legújabb")
  await expectList(page, KIND_SINGLE_AND_TEXT_NEWEST)
  await expectSelected(page, "r-menu")
  await expectPreview(page, "r-menu")

  await page.locator("#inbox-row-r-text").click()
  await expectSelected(page, "r-text")
  await expectPreview(page, "r-text")
  await clickToggle(page, "Rendezés", "Legrégebb óta vár")
  await expectList(page, KIND_SINGLE_AND_TEXT_OLDEST)
  await expectSelected(page, "r-text")
  await expectPreview(page, "r-text")
})

test("shows the session id s-w27 in the row badge, filter label, session group heading and active filter", async ({
  page,
}) => {
  await openDesk(page)
  const row = await readRow(page, "r-price")
  expect(row.badges).toEqual([...expectedReview("r-price").badges])
  expect(row.badges).toContain("s-w27")
  expect(row.badges.filter((badge) => badge === "s-w27")).toHaveLength(1)

  await page.locator("#inbox-row-r-price").click()
  await expectSelected(page, "r-price")
  const sessionBadgeButton = page.getByRole("button", {
    name: "Szűrés erre a sessionre: s-w27",
    exact: true,
  })
  await expect(sessionBadgeButton).toBeVisible()
  await expect(sessionBadgeButton).toHaveText("s-w27")

  await clickToggle(page, "Csoportosítás", "Session")
  await expect.poll(async () => readGroupHeadings(page)).toEqual(["s-w22 (1)", "s-w27 (3)"])
  await expectPreview(page, "r-price")

  await sessionBadgeButton.click()
  await expectList(page, { headings: ["s-w27 (3)"], ids: ["r-price", "r-text", "r-menu"] })
  expect(await readFilterChips(page)).toEqual({ session: "s-w27" })
  const activeChip = page
    .locator('[data-slot="badge"]')
    .filter({ has: page.getByRole("button", { name: "Sessionszűrő törlése", exact: true }) })
  await expect(activeChip).toHaveText("s-w27")
})

test("filters the waiting list from the r-price view by the issue row and restores the other issue on a second click", async ({
  page,
}) => {
  await openDesk(page)
  await page.locator("#inbox-row-r-price").click()
  await expectSelected(page, "r-price")
  await page.locator("#inbox-row-r-price").dblclick()
  await expect.poll(async () => readBreadcrumbPage(page)).toBe(expectedReview("r-price").title)

  const issueButton = sidebarIssueButton(page, "SHOP-101")
  await issueButton.click()
  await expectList(page, ISSUE_SHOP_101_OLDEST)
  expect(await readFilterChips(page)).toEqual({ issue: "SHOP-101" })
  await issueButton.click()
  await expectList(page, WAITING_BY_ISSUE_OLDEST)
  expect(await readFilterChips(page)).toEqual({})
})

test("uses the prototype 390/400 checkout header for the width warning in the row and keyboard-selected preview", async ({
  page,
}) => {
  const shot = await readCheckoutWidthShot()
  expect(shot).toEqual({
    id: "r-checkout1-b-390",
    src: "/api/media/picture-13.svg",
    width: 390,
    measuredWidth: 400,
  })
  await openDesk(page)
  await expectSelected(page, "r-checkout1")
  await page.keyboard.press("j")
  await expectSelected(page, "r-text")
  expect((await readPreview(page)).badges).not.toContain("Szélesség eltér")

  await page.keyboard.press("k")
  await expectSelected(page, "r-checkout1")
  await expectPreview(page, "r-checkout1")
  await expectRow(page, "r-checkout1")
  const row = await readRow(page, "r-checkout1")
  const preview = await readPreview(page)
  expect(row.badges).toEqual([...expectedReview("r-checkout1").badges])
  expect(row.badges).toContain("Szélesség eltér")
  expect(row.selected).toBe(true)
  expect(preview.badges).toEqual([...expectedReview("r-checkout1").badges])
  expect(preview.badges).toContain("Szélesség eltér")

  const rowWarning = page
    .locator('#inbox-row-r-checkout1 [data-slot="badge"]')
    .filter({ hasText: "Szélesség eltér" })
  const previewWarning = page
    .locator(`${PREVIEW_SELECTOR} [data-slot="badge"]`)
    .filter({ hasText: "Szélesség eltér" })
  await expect(rowWarning).toBeVisible()
  await expect(previewWarning).toBeVisible()
  const response = await page.request.get(`${deskUrl}${shot.src}`)
  await expect(response).toBeOK()
  await capture(page, "inbox-warning.png")
})
