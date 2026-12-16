import { execFileSync } from "node:child_process"
import { access } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { DeskOpenInput } from "@easter-review-desk-mcp/contract/mcp/desk-open"
import { expect, type Browser, type Page } from "@playwright/test"
import { postDecision, uploadReview } from "../app-routes/api.ts"
import { textItem } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { expectCleanViewer, expectScreen, readActiveMenuLabels, readMenuLabels } from "../app-routes/reads.ts"
import { loadReferenceGolden, type ReferenceGolden } from "../app-routes/reference-golden.ts"
import { chromeWrapper, ownerPresent, withProfile } from "./profile.ts"
import { callDesk } from "./wire.ts"

const test = deskTest()
const extension = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const evidence = new URL("../../../../docs/evidence/issue-69/", import.meta.url)
const acknowledged = { content: [{ type: "text", text: "Megnyitva." }] }

test.beforeAll(() => {
  execFileSync("bun", ["run", "build"], { cwd: extension, stdio: "inherit" })
})

async function onlyWindow(browser: Browser) {
  const pages = browser.contexts().flatMap((context) => context.pages())
  expect(pages).toHaveLength(1)
  const [page] = pages
  if (!page) throw new Error("Missing Review Desk window")
  const session = await page.context().newCDPSession(page)
  const { windowId } = await session.send("Browser.getWindowForTarget")
  return { page, windowId }
}

type Screen = keyof ReferenceGolden["shell"]["screens"]

async function selectedScreen(page: Page, golden: ReferenceGolden, screen: Screen) {
  const reference = golden.shell.screens[screen]
  await expectScreen(page, reference.header)
  expect(await readActiveMenuLabels(page)).toEqual([reference.activeMenu])
  expect((await readMenuLabels(page)).slice(0, golden.shell.menuLabels.length)).toEqual(golden.shell.menuLabels)
}

async function picture(page: Page, name: string) {
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1440, 900, 2])
  await page.evaluate(async () => { await document.fonts.ready })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), animations: "disabled", scale: "device" })
}

test("opens one headed window for simultaneous clients, confirms redirects in order, and reopens after close", async ({ deskUrl, page: otherPage }) => {
  test.setTimeout(60000)
  expect(process.env.DISPLAY).toBeTruthy()
  const golden = await loadReferenceGolden()
  await withProfile(async (profile, connect) => {
    const title = "Fizetési űrlap"
    const requestedText = "Az űrlap bankkártyás fizetést fogad el."
    const otherText = "A fizetés után nyugtát küldünk."
    const item = textItem({ title, question: "Megfelel az űrlap?", after: { label: "Utána", text: requestedText } })
    const sameTitleItem = textItem({ title, question: "Megfelel az űrlap?", after: { label: "Utána", text: otherText } })
    const decided = textItem({ title: "Szállítási űrlap", question: "Megfelel a szállítási űrlap?" })
    const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
    const { reviewId: sameTitleId } = await uploadReview(deskUrl, sameTitleItem.meta, sameTitleItem.files)
    const { reviewId: decidedId } = await uploadReview(deskUrl, decided.meta, decided.files)
    await postDecision(deskUrl, decidedId, { outcome: "accepted", note: "Jóváhagyva." })

    const executable = await chromeWrapper(profile)
    const call = (input: DeskOpenInput, session = "second") => callDesk(deskUrl, profile, executable, session, input)
    expect(await Promise.all([call({ screen: "inbox" }, "first"), call({ screen: "inbox" })]))
      .toEqual([acknowledged, acknowledged])
    const browser = await connect()
    const { page, windowId } = await onlyWindow(browser)
    const session = await browser.newBrowserCDPSession()
    const deskPageSession = await page.context().newCDPSession(page)
    const otherPageSession = await otherPage.context().newCDPSession(otherPage)
    await deskPageSession.send("Emulation.setFocusEmulationEnabled", { enabled: false })
    await otherPageSession.send("Emulation.setFocusEmulationEnabled", { enabled: false })
    await session.send("Browser.setContentsSize", { windowId, width: 1440, height: 900 })
    await page.emulateMedia({ colorScheme: "light" })
    await expect(page).toHaveURL(`${deskUrl}/?screen=inbox`)
    const prompt = page.getByRole("alertdialog", { name: "Átirányítási kérés érkezett" })
    await expect(prompt).toHaveAccessibleDescription(`Az agent ide irányítana: ${golden.shell.screens.inbox.header}.`)
    await prompt.getByRole("button", { name: "Maradok" }).click()
    await selectedScreen(page, golden, "inbox")
    await expect(page.locator(`#inbox-row-${reviewId}`)).toBeVisible()
    await expect(page.locator(`#inbox-row-${sameTitleId}`)).toBeVisible()
    await expect(prompt).toBeHidden()
    await picture(page, "desk-open-inbox.png")

    const mismatchedAddress = new URL("/?different-project", deskUrl).href
    expect(await callDesk(deskUrl, profile, executable, "second", { screen: "decisions" }, mismatchedAddress)).toEqual({
      isError: true,
      content: [{ type: "text", text: `ServerUnreachable: A szerver nem érhető el. Ok: No HTTP fixture for ${mismatchedAddress}` }],
    })

    async function requestRedirect(input: DeskOpenInput, label: string) {
      await otherPage.bringToFront()
      await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false)
      expect(await call(input)).toEqual(acknowledged)
      await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true)
      await expect(prompt).toHaveAccessibleDescription(`Az agent ide irányítana: ${label}.`)
      const current = await onlyWindow(browser)
      expect(current.windowId).toBe(windowId)
      expect(current.page).toBe(page)
    }

    await requestRedirect({ review_id: reviewId }, `${title} (${reviewId})`)
    await prompt.getByRole("button", { name: "Maradok" }).click()
    await expect(prompt).toBeHidden()
    await selectedScreen(page, golden, "inbox")
    const back = page.getByRole("button", { name: golden.inbox.itemBackLabel, exact: true })
    await expect(back).toHaveCount(0)

    await requestRedirect({ review_id: reviewId }, `${title} (${reviewId})`)
    await prompt.getByRole("button", { name: "Megnyitom" }).click()
    await expectCleanViewer(page, title)
    const columns = page.getByTestId("text-columns")
    await expect(columns).toBeVisible()
    await expect(columns).toContainText(requestedText, { useInnerText: true })
    await expect(columns).not.toContainText(otherText, { useInnerText: true })
    await expect(back).toBeVisible()
    await expect(prompt).toBeHidden()
    await picture(page, "desk-open-review.png")

    for (const screen of ["submissions", "decisions"] as const) {
      await requestRedirect({ screen }, golden.shell.screens[screen].header)
      await prompt.getByRole("button", { name: "Megnyitom" }).click()
      await selectedScreen(page, golden, screen)
    }
    await expect(prompt).toBeHidden()
    await picture(page, "desk-open-decisions.png")

    const disconnected = new Promise<void>((resolve) => { browser.once("disconnected", () => { resolve() }) })
    await page.close()
    await disconnected
    await expect.poll(() => ownerPresent(profile)).toBe(false)
    expect(await call({ screen: "submissions" })).toEqual(acknowledged)
    const reopened = await onlyWindow(await connect())
    await expect(reopened.page).toHaveURL(`${deskUrl}/?screen=submissions`)
    await selectedScreen(reopened.page, golden, "submissions")
    await expect(reopened.page.getByRole("alertdialog")).toHaveCount(0)
  })
})

test("reports the exact missing-Chrome error to two simultaneous stdio clients and opens zero windows", async ({ deskUrl }) => {
  await withProfile(async (profile) => {
    const executable = join(profile, "missing-chrome")
    const input = { screen: "inbox" }
    const missing = {
      isError: true, content: [{ type: "text", text: "Hiba: a Review Desk felülete Chrome-ot kíván" }],
    }
    expect(await Promise.all(["first", "second"].map((session) => callDesk(deskUrl, profile, executable, session, input))))
      .toEqual([missing, missing])
    expect(await ownerPresent(profile)).toBe(false)
    await expect(access(join(profile, "DevToolsActivePort"))).rejects.toMatchObject({ code: "ENOENT" })
  })
})
