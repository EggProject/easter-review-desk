import { createReader, login, signIn } from "../../src/browser/login.ts"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { launchChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { config } from "../../src/config.ts"
import { readDecisionDetail, readDeskReviews, uploadReview } from "../app-routes/api.ts"
import { expectScreen, saveDecisionThroughPanel } from "../app-routes/reads.ts"
import { configureDesk } from "../live-page-submit/harness.ts"
import { decodeTarget, deploy, evidence } from "./config.ts"
import { createApp, runUntilHealthy } from "./engine.ts"
import { decisionNote, htmlReview, markNote, option } from "./item.ts"
import { forward } from "./proxy.ts"

const product = fileURLToPath(new URL("../../../../apps/extension/", import.meta.url))
const shot = (page: Page, name: string) => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, evidence)) })
const frame = (page: Page) => page.frameLocator("iframe")
// The frame reports which marks it found; until then the row says the mark is not visible.
const markShown = (page: Page) => expect(markRow(page).getByText("Most nem látszik", { exact: true })).toHaveCount(0)
const markRow = (page: Page) => page.getByRole("region", { name: "Jelölések" }).getByRole("listitem").filter({ hasText: markNote })

function target() {
  const value = process.env[deploy.targetVariable]
  if (value === undefined) throw new Error(`${deploy.targetVariable} is not set: run this suite through bun run browser docker-deploy`)
  return decodeTarget(value)
}

async function markCheckout(page: Page) {
  const draw = page.getByRole("button", { name: "Jelölés rajzolása", exact: true })
  // Only a ready extension bridge enables drawing.
  await expect(draw).toBeEnabled()
  await draw.click()
  await expect(frame(page).locator("html")).toHaveCSS("touch-action", "none")
  // The picking hint moves the frame down; the click waits until the layout holds it.
  await expect(page.getByText("Kattints egy elemre, vagy húzz keretet a területre. Az Escape kilép.", { exact: true })).toBeVisible()
  await frame(page).locator("#checkout").click()
  await expect(page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })).toBeVisible()
  await page.getByRole("textbox", { name: "Mit látsz itt?" }).fill(markNote)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(markRow(page)).toHaveCount(1)
}

for (const separate of [false, true]) test((separate ? "separate hosts " : "same host ") + "the app in Docker keeps a submitted, marked and decided HTML item across a container restart", async () => {
  const host = `${deploy.service}-${crypto.randomUUID()}`
  const desk = await forward(host)
  try {
    const html = await forward(host)
    try {
      const origin = separate ? desk.origin.replace(config.fixtures.host, "localhost") : desk.origin
      const container = await createApp(target(), host, desk.port, html.port, origin)
      await reviewAndRestart(container, origin, html.origin, join(target().data, host))
    } finally {
      await html.close()
    }
  } finally {
    await desk.close()
  }
})

async function openChrome(desk: string) {
  expect(prebuiltExtension(product).status, "extension build exit code").toBe(0)
  // A native scale under the emulated one keeps input aligned with the out-of-process frame.
  const scale = config.browser.deviceScaleFactor
  const chrome = await launchChromeWithExtension(join(product, config.extensionBuild), scale, [`${deploy.scaleFlag}=${String(scale)}`])
  try {
    await configureDesk(chrome.context, chrome.extensionId, desk)
    return chrome
  } catch (error) {
    await chrome.close()
    throw error
  }
}

async function reviewAndRestart(container: string, desk: string, html: string, folder: string) {
  // Saving the extension options only needs the address. It can overlap Docker's first health check.
  const [app, browser] = await Promise.allSettled([runUntilHealthy(container, "start"), openChrome(desk)])
  if (browser.status === "rejected") throw new Error("Extension startup failed", { cause: browser.reason })
  const chrome = browser.value
  try {
    if (app.status === "rejected") throw new Error("Container startup failed", { cause: app.reason })
    const user = createReader(folder, desk)
    const release = await login(folder, desk, user)
    try {
      const { reviewId } = await uploadReview(desk, htmlReview.meta, htmlReview.files)
      const page = await chrome.context.newPage()
      const reviewUrl = `${desk}/?review=${encodeURIComponent(reviewId)}`
      const cdp = await chrome.context.newCDPSession(page)
      await cdp.send("Network.setCookieControls", {
        enableThirdPartyCookieRestriction: true,
      })
      await page.goto(reviewUrl)
      await expect(page.getByLabel("Jelszó")).toBeVisible()
      const proof = async (name: string) => {
        if (desk.includes("localhost")) await page.screenshot({ path: fileURLToPath(new URL(`../issue-468/${name}.png`, evidence)) })
      }
      await proof("signin")
      const loaded = page.waitForRequest(request => request.url().startsWith(html + "/html/") && request.resourceType() === "document")
      await signIn(page, user)
      const entry = await loaded
      const cookie = await entry.headerValue("cookie")
      expect(cookie).toContain("__Host-desk-html=")
      if (desk.includes("localhost")) expect(cookie).not.toContain("session_token")
      await expect(frame(page).locator("body")).toHaveAttribute("data-cookies", /^(blocked)?$/)
      await expect(frame(page).locator("body")).toHaveCSS("margin-top", "32px")
      await expect(frame(page).locator("img")).toHaveJSProperty("naturalWidth", 12)
      // The extension captures the visible tab, so the review page has to be the front tab.
      await page.bringToFront()
      await expectScreen(page, htmlReview.meta.title)
      await expect(frame(page).locator("#checkout")).toBeVisible()
      expect(new URL(await frame(page).locator("#checkout").evaluate(element => element.ownerDocument.URL)).origin).toBe(html)
      await shot(page, "docker-html-submitted")

      await markCheckout(page)
      await shot(page, "docker-html-marked")
      await proof("marked")

      const decision = await saveDecisionThroughPanel(page, { option: option.label, note: decisionNote, button: "Elfogadom" })
      expect(decision).toMatchObject({ reviewId, outcome: "accepted", optionLabel: option.label, note: decisionNote })
      // After the decision the Desk moves on to the queue, so the decided item is opened again.
      await page.goto(reviewUrl)
      await expect(page.getByText(decisionNote, { exact: true }).first()).toBeVisible()
      await expect(markRow(page)).toHaveCount(1)
      await markShown(page)
      await shot(page, "docker-html-decided")
      await proof("decided")

      const events = await runUntilHealthy(container, "restart")
      console.log(`Docker events of ${container}: ${events.join(", ")}`)
      await page.reload()
      await expectScreen(page, htmlReview.meta.title)
      await expect(markRow(page)).toHaveCount(1)
      await expect(page.getByText(decisionNote, { exact: true }).first()).toBeVisible()

      const stored = (await readDeskReviews(desk)).find((review) => review.id === reviewId)
      expect(stored?.decisionId, "decision after the restart").toBe(decision.id)
      expect(stored?.markers.map((marker) => marker.note), "marks after the restart").toEqual([markNote])
      expect((await readDecisionDetail(desk, decision.id)).decision).toMatchObject({ id: decision.id, note: decisionNote, outcome: "accepted" })
      await markShown(page)
      await shot(page, "docker-html-after-restart")
      await page.getByRole("button", { name: "Fiók" }).click()
      await page.getByRole("button", { name: "Kijelentkezés" }).click()
      await expect(page.getByLabel("Jelszó")).toBeVisible()
      await proof("signed-out")
      const refused = page.waitForResponse(entry.url())
      await page.goto(entry.url()).catch((error: unknown) => {
        if (!(error instanceof Error && error.message.includes("ERR_HTTP_RESPONSE_CODE_FAILURE"))) throw error
      })
      expect((await refused).status()).toBe(401)
    } finally {
      release()
    }
  } finally {
    await chrome.close()
  }
}
