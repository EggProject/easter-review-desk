import { expect, test } from "@playwright/test"
import { authenticate } from "../../src/browser/login.ts"
import { withRelease } from "../../src/browser/rendered.ts"
import { startProductionDesk } from "../live-page-submit/service.ts"
import { requirePlatform, screenLaunch } from "./config.ts"
import { beforeMain, evidence } from "./probes/boot.ts"
import { beforeSnapshot, recordFirstFrame, watchSplash } from "./probes/splash.ts"

test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })
test.use({ launchOptions: screenLaunch })

for (const scenario of ["fast", "held", "reduced"] as const) {
  test(`splash on ${scenario} sign-in startup`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: scenario === "reduced" ? "reduce" : "no-preference" })
    await page.addInitScript(recordFirstFrame)
    const probe = await beforeMain(page, "system", async () => {
      const handle = await page.evaluateHandle(watchSplash, { pause: scenario === "fast", screen: "#root #email" })
      if (scenario === "reduced") expect(await handle.evaluate(state => state.count)).toBe(0)
      else expect(await handle.evaluate(state => state.openingEnd)).toBeCloseTo(4180)
      if (scenario === "held") {
        expect(await handle.evaluate(state => state.opened)).toEqual([{ name: "v", running: true }])
        await expect(page.locator("#root")).toBeEmpty()
        await expect(page.locator("#splash")).toHaveCSS("opacity", "1")
        // A Playwright screenshot can wait for fonts, whose load waits for the held main script.
        const session = await page.context().newCDPSession(page)
        const capture = await withRelease(() => session.send("Page.captureScreenshot"), () => session.detach())
        await evidence("splash-held", Buffer.from(capture.data, "base64"))
      }
      return handle
    })
    await withRelease(async () => {
      expect(await probe.evaluate(state => state.ready)).toBe(true)
      if (scenario === "fast") await probe.evaluate(state => { state.resume() })
      const events = await probe.evaluate(state => state.removed)
      console.log("Splash", scenario, events)
      const fade = ["fading", "faded", "removed"]
      expect(events).toEqual(scenario === "reduced" ? ["ready", "removed"] :
        scenario === "fast" ? ["ready", "opened", ...fade] : ["opened", "ready", ...fade])
      expect(await page.evaluate(() => performance.getEntriesByName("splash-first-frame").length)).toBe(1)
      await expect(page.locator("#splash")).toHaveCount(0)
      await expect(page.getByLabel("E-mail-cím")).toBeEditable()
    }, () => probe.dispose())
  })
}

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  const animated = reducedMotion === "no-preference"
  const title = animated ? "splash blocks focus and shortcuts until the signed-in Desk is uncovered"
    : "splash waits for the signed-in Desk's first snapshot"
  test(title, async ({ page }) => {
    const desk = await startProductionDesk()
    await withRelease(async () => {
      await page.emulateMedia({ reducedMotion })
      await authenticate(page.context(), desk.url)
      const probe = await beforeSnapshot(page, desk.url, { pause: animated, screen: "#root section[aria-label='Várakozók']" })
      await withRelease(async () => {
        expect(await probe.evaluate(state => state.ready)).toBe(true)
        const sidebar = page.locator('[data-slot="sidebar"]')
        const trigger = page.locator('header [data-sidebar="trigger"]')
        if (animated) {
          expect(await trigger.evaluate((button: HTMLButtonElement) => {
            button.focus()
            return document.activeElement === button
          })).toBe(false)
          await page.keyboard.press("Control+b")
          await expect(sidebar).toHaveAttribute("data-state", "expanded")
          await probe.evaluate(state => { state.resume() })
        }
        expect(await probe.evaluate(state => state.removed)).toEqual(animated
          ? ["ready", "opened", "fading", "faded", "removed"] : ["ready", "removed"])
        await expect(page.getByRole("button", { name: "Fiók", exact: true })).toBeEnabled()
        await expect(page.locator("#splash")).toHaveCount(0)
        await expect(sidebar).toHaveAttribute("data-state", "expanded")
        await trigger.focus()
        await expect(trigger).toBeFocused()
        await page.keyboard.press("Control+b")
        await expect(sidebar).toHaveAttribute("data-state", "collapsed")
      }, () => probe.dispose())
    }, desk.stop)
  })
}
