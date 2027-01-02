import { config, fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { AssignmentRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { decisionComparison, deskComparison } from "@easter-review-desk/test-fixtures/browser/desk-samples"
import { Schema } from "effect"
import settings from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { catalogues } from "../app-routes/decision-language.ts"
import { workerFor } from "../live-page-marks/harness.ts"
import { extensionSettings } from "./config.ts"

import { compareControls, controlPixels, controlSurface } from "./control-images.ts"

type ReviewScreen = "images" | "batches"

type DeskScreen = "desk-shell" | "desk-inbox" | "desk-decisions" | "desk-submissions" | "desk-account"

declare const chrome: { storage: { local: { set(values: Record<string, string>): Promise<void> } } }

const builds = fileURLToPath(new URL("../../../../dist/browser/", import.meta.url))

export async function openControlWeb(
  page: Page, language: Language, mode: Mode, path: "/" | "/login" | "/consent" = "/",
  controls?: "reference" | "shared" | "complex" | "complex-reference" | "marks" | "marks-reference" | "review" | "review-reference" | ReviewScreen | `${ReviewScreen}-reference` | DeskScreen | `${DeskScreen}-reference`, onEscape?: "refuse" | "target" | "none",
) {
  if (controls) await page.setViewportSize(extensionSettings.panel)
  const directory = join(builds, "web-controls")
  const index = await readFile(join(directory, "index.html"), "utf8")
  const html = index.replace("<head>", '<head><meta name="review-desk-html-origin" content="">')
  const requests: string[] = []
  const started = Promise.withResolvers<undefined>()
  await page.route(fixtureAddress + "/**", async route => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: html })
    if (pathname === "/api/html-ticket" || pathname === preferencesPath) {
      requests.push(request.method() + " " + pathname)
      // Neither request receives a response until the other one has started.
      if (requests.includes("POST /api/html-ticket") && requests.includes("GET " + preferencesPath)) started.resolve(undefined)
      if (path !== "/") return route.abort()
      await started.promise
      if (pathname === preferencesPath) return route.fulfill({ json: { language, mode, theme: themeConfig.default } })
      return route.fulfill({ body: "test-session" })
    }
    if (pathname === "/html/.session") {
      requests.push(request.method() + " " + pathname)
      return route.fulfill({ status: request.postData() === "test-session" ? 204 : 400 })
    }
    if (pathname === eventsRoutes.stream && controls?.endsWith("-reference")) {
      // The reference starts with the same fixed snapshot as the shared example.
      return route.fulfill({ status: 204 })
    }
    if (controls?.startsWith("desk-") && controls.endsWith("-reference")) {
      const url = new URL(request.url())
      if (pathname === queriesRoutes.searchDecisions) {
        const outcome = url.searchParams.get("outcome")
        const issue = url.searchParams.get("issue")
        const decisions = deskComparison.decisions.filter(decision =>
          (!outcome || decision.outcome === outcome) && (!issue || decision.issueKey === issue)
        )
        return route.fulfill({ json: { decisions } })
      }
      for (const decision of deskComparison.decisions) {
        if (pathname === queriesRoutes.decisionDetail.replace(":decisionId", decision.id)) {
          return route.fulfill({ json: { decision, round: decisionComparison.round } })
        }
      }
      for (const submission of deskComparison.submissions) {
        if (pathname === submissionsRoutes.assign.replace(":submissionId", submission.id)) {
          const assigned = Schema.decodeUnknownSync(AssignmentRequest)(request.postDataJSON())
          return route.fulfill({ json: { ...submission, ...assigned } })
        }
      }
      if (pathname === "/api/auth/api-key/list") {
        return route.fulfill({ json: { apiKeys: [], total: 0 } })
      }
      if (pathname === "/api/auth/api-key/create") {
        return route.fulfill({ json: { id: "1", key: "example-1" } })
      }
      if (pathname === "/api/auth/api-key/delete") return route.fulfill({ json: { success: true } })
      if (pathname.startsWith("/api/auth/")) {
        return route.fulfill({ status: 401, json: { message: "Invalid example", code: "INVALID_EXAMPLE" } })
      }
    }
    if (pathname === "/recording.mp4") {
      const body = await readFile(join(directory, pathname))
      const range = request.headers().range
      const headers = { "accept-ranges": "bytes", "content-type": "video/mp4" }
      if (!range) return route.fulfill({ body, headers })
      const parts = /^bytes=(\d+)-(\d*)$/.exec(range)
      const start = Number(parts?.[1])
      const end = parts?.[2] ? Math.min(Number(parts[2]), body.length - 1) : body.length - 1
      if (!parts || start > end) {
        return route.fulfill({ status: 416, headers: { "content-range": "bytes */" + String(body.length) } })
      }
      return route.fulfill({
        status: 206,
        headers: { ...headers, "content-range": `bytes ${String(start)}-${String(end)}/${String(body.length)}` },
        body: body.subarray(start, end + 1),
      })
    }
    return route.fulfill({ path: join(directory, pathname) })
  })
  const search = controls ? "?controls=" + controls : ""
  await page.goto(fixtureAddress + path + search + (onEscape ? "&onEscape=" + onEscape : ""))
  await expect(page.locator("#splash")).toHaveCount(0)
  return requests
}

export async function withControlExtension(
  language: Language, mode: Mode, check: (page: Page, url: string) => Promise<void>,
  target?: "options" | "sidepanel",
  launchArguments: readonly string[] = [],
) {
  const loaded = await launchChromeWithExtension(join(builds, "extension-controls"), undefined, launchArguments)
  await withRelease(async () => {
    const worker = await workerFor(loaded.context, loaded.extensionId)
    await worker.evaluate(async ({ key, language }) => {
      await chrome.storage.local.set({ [key]: language })
    }, { key: settings.storageKey, language })
    for (const name of target ? [target] : ["options", "sidepanel"]) {
      const page = await loaded.context.newPage()
      if (name === "sidepanel") await page.setViewportSize(extensionSettings.panel)
      await page.addInitScript(({ key, mode }) => {
        localStorage.setItem(key, mode)
      }, { key: themeConfig.modeStorageKey, mode })
      await check(page, "chrome-extension://" + loaded.extensionId + "/" + name + ".html")
      await page.close()
    }
  }, () => loaded.close())
}

export async function compareDeskScreen(
  page: Page, language: Language, mode: Mode, screen: DeskScreen,
  ready: (target: Page, wide: boolean) => Promise<void>, exercise: (target: Page) => Promise<void>,
  launchArguments: readonly string[],
) {
  async function capture(target: Page) {
    await controlSurface(target, language, mode)
    await target.setViewportSize({ width: extensionSettings.panel.width, height: extensionSettings.stackedReviewHeight })
    await ready(target, false)
    const stacked = await controlPixels(target, 0)
    await target.setViewportSize(config.browser.viewport)
    await ready(target, true)
    const wide = await controlPixels(target, screen === "desk-shell" ? 3 : 0, config.browser.viewport.width)
    return { stacked, wide }
  }
  await openControlWeb(page, language, mode, "/", `${screen}-reference`)
  const original = await capture(page)
  await exercise(page)
  const check = async (target: Page) => {
    const current = await capture(target)
    compareControls(original.stacked, current.stacked)
    compareControls(original.wide, current.wide)
    await exercise(target)
  }
  const web = await page.context().newPage()
  await withRelease(async () => {
    await openControlWeb(web, language, mode, "/", screen)
    await check(web)
  }, () => web.close())
  await withControlExtension(language, mode, async (tab, url) => {
    await tab.goto(url + "?controls=" + screen)
    await check(tab)
  }, "sidepanel", launchArguments)
}

/** Compare both clients with the independently rendered, production React screen. */
export async function compareReviewScreen(
  language: Language, mode: Mode, screen: ReviewScreen,
  ready: (target: Page) => Promise<void>, exercise: (target: Page) => Promise<void>,
  launchArguments: readonly string[],
) {
  const width = extensionSettings.panel.width
  async function stackedHeight(target: Page) {
    await controlSurface(target, language, mode)
    await ready(target)
    await target.setViewportSize({ width, height: extensionSettings.stackedReviewHeight })
    await expect(target.getByRole("separator")).toHaveCount(0)
    return target.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].filter(image => image.currentSrc).map(image => image.decode()))
      return document.documentElement.scrollHeight
    })
  }
  async function capture(target: Page, height: number) {
    await target.setViewportSize({ width, height })
    const stacked = await controlPixels(target, 0)
    await target.setViewportSize(config.browser.viewport)
    await expect(target.getByRole("separator").first()).toBeVisible()
    const wide = await controlPixels(target, 0, config.browser.viewport.width)
    return { stacked, wide }
  }
  // Keep the reference and both clients in the same Chrome renderer configuration.
  // withControlExtension owns the isolated context and closes all three tabs.
  await withControlExtension(language, mode, async (tab, url) => {
    const reference = await tab.context().newPage()
    const web = await tab.context().newPage()
    await pinTheme(reference)
    await pinTheme(web)
    await openControlWeb(reference, language, mode, "/", `${screen}-reference`)
    await openControlWeb(web, language, mode, "/", screen)
    await tab.goto(url + "?controls=" + screen)
    // Use one full-page height so a native scrollbar never narrows just one client.
    const heights = await Promise.all([reference, web, tab].map(stackedHeight))
    const height = Math.max(...heights)
    const original = await capture(reference, height)
    await exercise(reference)
    for (const target of [web, tab]) {
      const current = await capture(target, height)
      compareControls(original.stacked, current.stacked)
      compareControls(original.wide, current.wide)
      await exercise(target)
    }
  }, "sidepanel", launchArguments)
}

export async function checkControls(page: Page, language: Language, mode: Mode) {
  const { cancel, batch } = catalogues[language].editors
  const root = page.locator("html")
  await expect(root).toHaveAttribute("lang", language)
  await expect(root).toHaveAttribute("data-theme", themeConfig.default)
  await expect(root).toHaveAttribute("data-mode", mode)
  const trigger = page.getByRole("button", { name: batch.ok, exact: true })
  await expect(trigger).toHaveClass("review-desk-button")
  await page.keyboard.press("Tab")
  await expect(trigger).toBeFocused()
  await page.keyboard.press("Enter")
  const popup = page.getByRole("dialog", { name: batch.clearComment })
  await expect(popup).toHaveClass("desk-dialog-popup")
  await expect(popup).toHaveAccessibleDescription(batch.clearHint)
  await expect(popup).toHaveAttribute("aria-modal", "true")
  const dismiss = popup.getByRole("button", { name: cancel })
  const confirm = popup.getByRole("button", { name: batch.confirmDelete })
  await expect(dismiss).toBeFocused()
  await expect(dismiss).toHaveAttribute("data-variant", "outline")
  if (mode === "dark") {
    expect(await dismiss.evaluate(button => {
      const styles = getComputedStyle(button)
      const footerBorder = styles.getPropertyValue("--ep-slate-400").trim()
      return footerBorder.length > 0 && styles.getPropertyValue("--input").trim() === footerBorder
    })).toBe(true)
  }
  await expect(confirm).toHaveClass("review-desk-button")
  await expect(confirm).toHaveAttribute("data-variant", "default")
  await expect(confirm).toHaveCSS("font-family", /Roboto/)
  expect(await confirm.evaluate(async button => {
    await document.fonts.ready
    return [...document.fonts].some(face => face.family === "Roboto" && face.status === "loaded")
      && button.scrollWidth <= button.clientWidth
      && document.documentElement.scrollWidth <= window.innerWidth
  })).toBe(true)
  await page.keyboard.press("Shift+Tab")
  await expect(confirm).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(dismiss).toBeFocused()
  if (page.url().endsWith("/sidepanel.html")) {
    await page.setViewportSize(extensionSettings.shortPanel)
    await expect(popup).toBeInViewport({ ratio: 1 })
    await expect(popup).toHaveCSS("overflow-y", "auto")
    await popup.getByRole("heading").scrollIntoViewIfNeeded()
    await expect(popup.getByRole("heading")).toBeInViewport({ ratio: 1 })
    await page.keyboard.press("Tab")
    await expect(confirm).toBeFocused()
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await page.setViewportSize(extensionSettings.panel)
  }
  await page.keyboard.press("Escape")
  await expect(popup).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await page.keyboard.press("Space")
  await expect(dismiss).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(confirm).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(popup).toHaveCount(0)
  await expect(trigger).toBeFocused()
}
