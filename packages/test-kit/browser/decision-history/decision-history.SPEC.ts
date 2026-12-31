import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"
import { screenshotAnimations } from "../../playwright.config.ts"
import { evidenceUrl, suite } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Page, type Route } from "@playwright/test"
import { accentControl, accentDecision, accentQueries } from "@easter-review-desk/test-fixtures/decision-accent-search"
import { capture } from "../app-routes/reads.ts"
import { seed, test } from "./browser-fixture.ts"
import { historyNotes, restartNotes, waitingIds } from "@easter-review-desk/test-fixtures/browser/decision-history/cases"
import { history } from "./read-fixture.ts"

const descending = ["D-0004", "D-0003", "D-0002", "D-0001"]
const evidence = evidenceUrl(suite.historyEvidence)
const detail = (page: Page) => page.getByRole("dialog", { name: "Döntés részletei" })
const opener = (page: Page, id: string) => page.getByRole("button", { name: `${id} részletei`, exact: true })
const row = (page: Page, id: string) => page.getByRole("row").filter({ has: opener(page, id) })
const search = (page: Page) => page.getByRole("searchbox", { name: "Keresés a döntések között" })
const ids = (page: Page) => page.getByRole("table").getByRole("button", { name: /részletei$/ })

test("lists four saved decisions and two waiting reviews across both sessions in newest-first order", async ({
  deskUrl, page, request,
}) => {
  const { saved } = history(await seed(request, deskUrl, "history"))
  expect(saved.map(({ id }) => id).reverse()).toEqual(descending)
  expect(saved.map(({ note }) => note)).toEqual(historyNotes)
  await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
  await page.goto(`${deskUrl}/?screen=decisions`)
  await expect(ids(page)).toHaveText(descending)
  await expect(row(page, "D-0004").getByRole("cell").nth(4)).toHaveText("s-w27")
  await expect(row(page, "D-0003").getByRole("cell").nth(4)).toHaveText("s-w22")
  for (const { id, note } of saved) {
    await expect(row(page, id).getByRole("cell").last()).toHaveText(note)
  }
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL("decision-table.png", evidence)), animations: screenshotAnimations })

  await page.getByRole("button", { name: "Várakozók", exact: true }).click()
  const inbox = page.getByRole("region", { name: "Várakozók" })
  await expect(inbox.locator('[id^="inbox-row-"]')).toHaveCount(waitingIds.length)
  for (const id of waitingIds) await expect(inbox.locator(`#inbox-row-${id}`)).toBeVisible()
})

test("searches the four fields and filters by exact outcome and issue IDs", async ({ deskUrl, page, request }) => {
  await seed(request, deskUrl, "history")
  await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
  await page.goto(`${deskUrl}/?screen=decisions`)
  for (const [term, id] of [
    ["D-0001", "D-0001"],
    ["Betűköz", "D-0003"],
    ["Maradjon a méret", "D-0004"],
    ["A gomb helye még változzon.", "D-0002"],
  ] as const) {
    await search(page).fill(term)
    await expect(ids(page)).toHaveText([id])
  }
  for (const term of ["unmatched < >", "Product card"]) {
    await search(page).fill(term)
    await expect(page.getByRole("region", { name: "Döntések" }).locator("[aria-busy]"))
      .toHaveAttribute("aria-busy", "false")
    await expect(page.getByText("Nincs a keresésnek megfelelő döntés")).toBeVisible()
    await expect(ids(page)).toHaveCount(0)
  }
  await search(page).clear()
  const outcome = page.getByRole("group", { name: "Döntés eredménye" })
  await outcome.getByRole("button", { name: "Elutasítva", exact: true }).click()
  await expect(ids(page)).toHaveText(["D-0002"])
  await outcome.getByRole("button", { name: "Változtatással", exact: true }).click()
  await expect(ids(page)).toHaveText(["D-0004"])
  await outcome.getByRole("button", { name: "Elfogadva", exact: true }).click()
  await expect(ids(page)).toHaveText(["D-0003", "D-0001"])
  await outcome.getByRole("button", { name: "Mind", exact: true }).click()
  await expect(ids(page)).toHaveText(descending)

  const issue = page.getByRole("combobox", { name: "Issue" })
  await issue.click()
  const option = page.getByRole("option", { name: "SHOP-101", exact: true })
  await expect(option).toBeVisible()
  await capture(page, "decision-filter.png", defaults.scenarios.desktopWidth, fileURLToPath(
    evidenceUrl(suite.filterEvidence)
  ))
  await option.click()
  await expect(ids(page)).toHaveText(["D-0004", "D-0003", "D-0001"])
  await issue.click()
  await page.getByRole("option", { name: "Minden issue", exact: true }).click()
  await expect(ids(page)).toHaveText(descending)
})

test("returns only the shared Ár decision for ar and AR", async ({ deskUrl, page, request }) => {
  await seed(request, deskUrl, "accent")
  await page.goto(`${deskUrl}/?screen=decisions`)
  await expect(ids(page)).toHaveText([accentDecision.id, accentControl.id])
  for (const term of accentQueries) {
    const query = page.waitForResponse((response) =>
      new URL(response.url()).searchParams.get("text") === term && response.ok()
    )
    await search(page).fill(term)
    await query
    await expect(ids(page)).toHaveText([accentDecision.id])
  }
})

test("opens detail by click, Enter and Space, restores focus, and passes both navigation IDs", async ({
  deskUrl, page, request,
}) => {
  const { pair: { reviewId } } = history(await seed(request, deskUrl, "history"))
  await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
  await page.goto(`${deskUrl}/?screen=decisions`)
  const open = opener(page, "D-0004")
  for (const action of ["click", "Enter", "Space"]) {
    if (action === "click") await row(page, "D-0004").getByText("Termékkártya: az ár mérete").click()
    else await open.press(action)
    const panel = detail(page)
    for (const expected of [
      "D-0004", "Elfogadva változtatással", "Maradjon a méret", historyNotes[3],
      "Termékkártya: az ár mérete", "Elfogadod a nagyobb árat a termékkártyán?",
    ]) {
      await expect(panel.getByText(expected, { exact: true })).toBeVisible()
    }
    const image = panel.getByRole("img", { name: "390 px széles képernyőkép" })
    expect(await rendered(image, () => image.evaluate((img: HTMLImageElement) => img.naturalWidth), matches(390))).toBe(390)
    if (action === "click") {
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: fileURLToPath(new URL("decision-detail.png", evidence)), animations: screenshotAnimations })
    }
    await panel.getByRole("button", { name: "Bezárás" }).click()
    await expect(panel).toBeHidden()
    await expect(open).toBeFocused()
  }
  await open.click()
  await detail(page).getByRole("button", { name: "Tétel megnyitása" }).click()
  await expect(page.getByTestId("navigation")).toHaveText(JSON.stringify({ reviewId, decisionId: "D-0004" }))
})

test("lists ordinary and batch decisions across a restart and opens each exact saved note", async ({
  deskUrl, page, request,
}) => {
  await seed(request, deskUrl, "restart")
  await page.goto(`${deskUrl}/?screen=decisions`)
  await expect(ids(page)).toHaveText(["D-0003", "D-0002", "D-0001"])
  for (const [index, note] of restartNotes.entries()) {
    const id = `D-000${String(index + 1)}`
    await expect(row(page, id).getByRole("cell").last()).toHaveText(note)
    await opener(page, id).click()
    const panel = detail(page)
    await expect(panel.getByText(id, { exact: true })).toBeVisible()
    expect(await panel.getByText(note, { exact: true }).textContent()).toBe(note)
    await panel.getByRole("button", { name: "Bezárás" }).click()
    await expect(panel).toBeHidden()
  }
})

test("reports the HTTP status in a translated error toast and preserves typed search", async ({ deskUrl, page, request }) => {
  await seed(request, deskUrl, "history")
  const replay = Promise.withResolvers<Route>()
  let initial = true
  await page.route(url => url.pathname === eventsRoutes.stream, async route => {
    if (initial) {
      initial = false
      await route.continue()
    } else {
      replay.resolve(route)
    }
  }, { times: 2 })
  await page.goto(`${deskUrl}/?screen=decisions`)
  await expect(ids(page)).toHaveText(descending)
  const searches: string[] = []
  await page.route(url => url.pathname === queriesRoutes.searchDecisions && url.searchParams.has("text"), route => {
    searches.push(route.request().url())
    return route.fulfill({ status: 503, json: { message: "A döntések most nem érhetők el." } })
  })
  await search(page).fill("Betűköz")
  const error = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(error).toBeVisible()

  // The new issue title proves that the screen applied the snapshot after the failed search.
  const stream = await replay.promise
  const response = await stream.fetch()
  await withRelease(async () => {
    const event = decodeLiveEvent((await response.text()).replace(/^data: /u, ""))
    if (event.kind !== "snapshot") throw new Error("Missing decision history snapshot")
    const issues = event.state.issues.map(issue => issue.key === "SHOP-101" ? { ...issue, title: "Kosár" } : issue)
    const body = `data: ${JSON.stringify({ ...event, state: { ...event.state, issues } })}\n\n`
    await stream.fulfill({ response, body })
  }, () => response.dispose())
  await page.getByRole("combobox", { name: "Issue" }).click()
  await expect(page.getByRole("option", { name: "SHOP-101 · Kosár", exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  expect(searches).toHaveLength(1)
  await expect(error).toHaveCount(1)
  await expect(error).toBeVisible()
  await expect(error.locator('[data-slot="toast-title"]')).toHaveText("A kérés sikertelen (HTTP 503).")
  await expect(error.locator(".text-destructive")).toBeVisible()
  await expect(page.getByRole("region", { name: "Döntések" }).locator("[aria-busy]"))
    .toHaveAttribute("aria-busy", "false")
  await expect(search(page)).toHaveValue("Betűköz")
})
