import { expect, test as base, type Page } from "@playwright/test"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { startProductionDesk } from "../live-page-submit/service.ts"
import { fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { pixels } from "../review-flows/shared/compare.ts"
import { requirePlatform, screenLaunch, settings } from "./config.ts"
import { beforeMain, evidence, readBuild } from "./probes/boot.ts"
import {
  beforeSnapshot, handOverPaper, holdFrames, markCrumple, paperReady, pauseSecondPrint, playMoments, recordFirstFrame, simulatePaper, waitForMark,
  watchSplash, workerStarted, workerStopped,
} from "./probes/splash.ts"

const signIn = "#root #email"
const crumpled = ["crumpling", "removed"], faded = ["fading", "faded", "removed"]
const marks = [workerStarted, workerStopped, paperReady] as const
const printing = "splash-printing-again"
const countMarks = (page: Page) => page.evaluate(names => names.map(name => performance.getEntriesByName(name).length), marks)

// The simulation takes seconds of processor time. The tests of what comes after it share one result of the real worker.
const test = base.extend<object, { paper: { readonly sheet: unknown } }>({
  paper: [async ({ browser }, use) => {
    const page = await browser.newPage(), { width, height } = settings.splash.viewport, { index } = await readBuild("system")
    // The sheet reaches past every edge of the screen.
    const aspect = (width + 2 * settings.splash.bleedPx) / (height + 2 * settings.splash.bleedPx)
    await use({ sheet: await withRelease(() => page.evaluate(simulatePaper, { index, aspect }), () => page.close()) })
  }, { scope: "worker" }],
})

test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })
test.use({ launchOptions: screenLaunch })

for (const scenario of ["fast", "held", "reduced"] as const) {
  test(`splash on ${scenario} sign-in startup`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: scenario === "reduced" ? "reduce" : "no-preference" })
    await page.addInitScript(recordFirstFrame)
    // Without a graphics card a smaller screen draws the paper sooner.
    if (scenario !== "reduced") await page.setViewportSize(settings.splash.resized)
    await page.addInitScript(markCrumple, { marks, simulates: true })
    const requests: string[] = []
    const { probe, frames } = await beforeMain(page, "system", async () => {
      const handle = await page.evaluateHandle(watchSplash, { pause: scenario === "fast", screen: signIn })
      if (scenario === "reduced") expect(await handle.evaluate(state => state.count)).toBe(0)
      else expect(await handle.evaluate(state => state.openingEnd)).toBeCloseTo(4180)
      if (scenario === "held") {
        expect(await handle.evaluate(state => state.opened)).toEqual([{ name: "v", running: true }])
        await expect(page.locator("#root")).toBeEmpty()
        await expect(page.locator("#splash")).toHaveCSS("opacity", "1")
        // Without the signal even the finished paper waits.
        await waitForMark(page, paperReady)
        expect(await handle.evaluate(state => state.events)).toEqual(["opened"])
        // A Playwright screenshot can wait for fonts, whose load waits for the held main script.
        const session = await page.context().newCDPSession(page)
        const capture = await withRelease(() => session.send("Page.captureScreenshot"), () => session.detach())
        await evidence("splash-held", Buffer.from(capture.data, "base64"))
      }
      page.on("request", request => { requests.push(request.url()) })
      return { probe: handle, frames: scenario === "held" ? await page.evaluateHandle(holdFrames) : undefined }
    })
    await withRelease(async () => {
      expect(await probe.evaluate(state => state.ready)).toBe(true)
      if (scenario === "fast") await probe.evaluate(state => { state.resume() })
      if (frames) await playMoments(probe, frames, [0, Infinity])
      const events = await probe.evaluate(state => state.removed)
      console.log("Splash", scenario, events)
      expect(events).toEqual(scenario === "reduced" ? ["ready", "removed"] :
        scenario === "fast" ? ["ready", "opened", ...crumpled] : ["opened", "ready", ...crumpled])
      expect(await countMarks(page)).toEqual(scenario === "reduced" ? [0, 0, 0] : [1, 1, 1])
      // The application loads its own files. The crumple brings none.
      const { scripts } = await readBuild("system")
      const own = new Set(scripts.map(({ name }) => `${fixtureAddress}/assets/${name}`))
      expect(requests.filter(url => url.endsWith(".js") ? !own.has(url) : url.startsWith("blob:"))).toEqual([])
      expect(await page.evaluate(() => performance.getEntriesByName("splash-first-frame").length)).toBe(1)
      await expect(page.locator("#splash")).toHaveCount(0)
      await expect(page.getByLabel("E-mail-cím")).toBeEditable()
    }, () => withRelease(() => probe.dispose(), async () => { await frames?.dispose() }))
  })
}

test("the page of the build carries the whole crumple", async () => {
  const { index, scripts } = await readBuild("system")
  // Only the renderer of the crumple names this extension.
  expect(index).toContain("WEBGL_lose_context")
  expect(scripts.filter(({ text }) => text.includes("WEBGL_lose_context"))).toEqual([])
})

test("the gold line starts its first move soon after the opening", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await beforeMain(page, "system", async () => {
    const line = page.locator("#splash .p")
    const filterAt = (milliseconds: number) => line.evaluate((element, milliseconds) => {
      for (const animation of element.getAnimations()) {
        animation.pause()
        animation.currentTime = milliseconds
      }
      return getComputedStyle(element).filter
    }, milliseconds)
    const opening = 4180
    expect(await filterAt(opening + settings.splash.lineRestsMs)).toBe("none")
    expect(await filterAt(opening + settings.splash.lineMovesMs)).toMatch(/^grayscale\(0\.\d+\)$/)
  })
})

// The part of the screen with the gold line, as one column of device pixels through its middle.
async function goldLine(page: Page) {
  const box = await page.locator("#splash .f").boundingBox()
  if (!box) throw new Error("Missing artwork")
  const x = box.x + box.width * settings.splash.lineCenter
  const { width, height, data } = pixels(await page.screenshot({ clip: { x, y: box.y, width: 1, height: box.height } }))
  const colorAt = (row: number) => [0, 8, 16].map(shift => (data[row * width] ?? 0) >> shift & 255)
  const brightness = Array.from({ length: height }, (_, row) => colorAt(row).reduce((sum, channel) => sum + channel, 0))
  const middle = height >> 1, edge = ((brightness[0] ?? NaN) + (brightness[middle] ?? NaN)) / 2
  // A smoothed end of the line counts from half of its color on.
  return { length: brightness.filter(value => value > edge).length, color: colorAt(middle) }
}

for (const [name, position] of Object.entries(settings.splash.linePositions)) {
  test(`the crumple takes over the ${name} gold line at once`, async ({ page, paper }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.addInitScript(markCrumple, { marks, simulates: false })
    await page.setViewportSize(settings.splash.viewport)
    const { probe, frames, before } = await beforeMain(page, "system", async () => {
      const probe = await page.evaluateHandle(watchSplash, { pause: false, screen: signIn })
      await handOverPaper(page, paper.sheet)
      await probe.evaluate((state, position) => { state.holdLine(position) }, position)
      return { probe, frames: await page.evaluateHandle(holdFrames), before: await goldLine(page) }
    })
    await withRelease(async () => {
      // The held line never ends its move, so a crumple that waited for it would never start.
      await probe.evaluate(state => state.crumpling)
      await frames.evaluate(state => state.show(0))
      const first = await goldLine(page)
      console.log("Gold line", name, { before, first })
      expect(Math.abs(first.length - before.length)).toBeLessThanOrEqual(settings.splash.lineTolerancePx)
      first.color.forEach((channel, index) => {
        expect(Math.abs(channel - (before.color[index] ?? NaN))).toBeLessThanOrEqual(settings.splash.colorTolerance)
      })
      // The splash under the paper goes after the second picture, and the end of the play removes the paper.
      await expect(page.locator("#splash")).toBeVisible()
      await playMoments(probe, frames, [0, 0])
      await expect(page.locator("#splash")).toBeHidden()
      expect(await probe.evaluate(state => state.events)).not.toContain("removed")
      await frames.evaluate(state => state.show(Infinity))
      expect(await probe.evaluate(state => state.removed)).toEqual(["opened", "ready", ...crumpled])
      await expect(page.getByLabel("E-mail-cím")).toBeEditable()
    }, () => withRelease(() => probe.dispose(), () => frames.dispose()))
  })
}

const failures = {
  "without WebGL2": () => { Reflect.deleteProperty(window, "WebGL2RenderingContext") },
  "without a WebGL2 context": () => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: () => null })
  },
  "without a worker": () => { Reflect.deleteProperty(window, "Worker") },
  "with a failing worker": () => {
    window.Worker = class extends Worker {
      constructor() { super("data:text/javascript,throw new Error('Broken on purpose')") }
    }
  },
  "with an unreadable paper": () => {
    window.Worker = class extends Worker {
      override postMessage() { this.dispatchEvent(new MessageEvent("messageerror")) }
    }
  },
}
for (const [name, fail] of Object.entries(failures)) {
  test(`splash fades ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.addInitScript(fail)
    const probe = await beforeMain(page, "system", () => page.evaluateHandle(watchSplash, { pause: false, screen: signIn }))
    await withRelease(async () => {
      await probe.evaluate(state => { state.holdLine(0) })
      const events = await probe.evaluate(state => state.removed)
      expect(events.filter(event => event !== "ready" && event !== "opened")).toEqual(faded)
      await expect(page.getByLabel("E-mail-cím")).toBeEditable()
    }, () => probe.dispose())
  })
}

test("a resized window crumples in its new size, and a lost context ends the crumple", async ({ page, paper }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.addInitScript(markCrumple, { marks, simulates: false })
  await page.addInitScript(pauseSecondPrint, printing)
  await page.setViewportSize(settings.splash.viewport)
  const { probe, frames } = await beforeMain(page, "system", async () => {
    const probe = await page.evaluateHandle(watchSplash, { pause: false, screen: signIn })
    await handOverPaper(page, paper.sheet)
    await page.setViewportSize(settings.splash.resized)
    await probe.evaluate(state => { state.holdLine(0) })
    return { probe, frames: await page.evaluateHandle(holdFrames) }
  })
  await withRelease(async () => {
    // The window changes once more while the print for its new size is made.
    await waitForMark(page, printing)
    await page.setViewportSize(settings.splash.viewport)
    await playMoments(probe, frames, [0, 0])
    const canvas = page.locator("body > canvas"), { width, height } = settings.splash.viewport
    const sizeOf = () => canvas.evaluate((element: HTMLCanvasElement) => [element.width / devicePixelRatio, element.height / devicePixelRatio])
    expect(await sizeOf()).toEqual([width, height])
    // The same shape needs no new paper, but every new size needs a new print.
    expect(await countMarks(page)).toEqual([1, 1, 3])
    await page.setViewportSize({ width: height, height: width })
    expect(await rendered(page, sizeOf, matches([height, width]))).toEqual([height, width])
    await canvas.evaluate((element: HTMLCanvasElement) => { element.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext() })
    // This moment is long before the end of the play.
    await playMoments(probe, frames, [0])
    expect(await probe.evaluate(state => state.removed)).toEqual(["opened", "ready", ...crumpled])
    await expect(page.getByLabel("E-mail-cím")).toBeEditable()
  }, () => withRelease(() => probe.dispose(), () => frames.dispose()))
})

for (const moment of ["simulated", "played"] as const) {
  test(`reduced motion ends the crumple at once while it is ${moment}`, async ({ page, paper }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.addInitScript(markCrumple, { marks, simulates: false })
    await page.setViewportSize(settings.splash.viewport)
    const { probe, frames } = await beforeMain(page, "system", async () => {
      const probe = await page.evaluateHandle(watchSplash, { pause: false, screen: signIn })
      await probe.evaluate(state => { state.holdLine(0) })
      // The worker that gets no paper to hand over never answers.
      if (moment === "played") await handOverPaper(page, paper.sheet)
      else await page.emulateMedia({ reducedMotion: "reduce" })
      return { probe, frames: await page.evaluateHandle(holdFrames) }
    })
    await withRelease(async () => {
      if (moment === "played") {
        await playMoments(probe, frames, [0, 0])
        await page.emulateMedia({ reducedMotion: "reduce" })
        // This moment is long before the end of the play.
        await playMoments(probe, frames, [0])
      }
      expect(await probe.evaluate(state => state.removed)).toEqual(moment === "played" ? ["opened", "ready", ...crumpled] : ["opened", "ready", "removed"])
      expect(await countMarks(page)).toEqual(moment === "played" ? [1, 1, 1] : [1, 1, 0])
      await expect(page.getByLabel("E-mail-cím")).toBeEditable()
    }, () => withRelease(() => probe.dispose(), () => frames.dispose()))
  })
}

test.describe("in front of the signed-in Desk", () => {
  test.use({ deviceScaleFactor: settings.splash.deskScale })

  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    const animated = reducedMotion === "no-preference"
    const title = animated ? "splash blocks focus and shortcuts until the signed-in Desk is uncovered"
      : "splash waits for the signed-in Desk's first snapshot"
    test(title, async ({ page, paper }) => {
      const desk = await startProductionDesk()
      await withRelease(async () => {
        await page.emulateMedia({ reducedMotion })
        await page.addInitScript(markCrumple, { marks, simulates: false })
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
            await handOverPaper(page, paper.sheet)
            const frames = await page.evaluateHandle(holdFrames)
            await probe.evaluate(state => { state.holdLine(0) })
            await playMoments(probe, frames, [0, Infinity])
          }
          expect(await probe.evaluate(state => state.removed)).toEqual(animated
            ? ["ready", "opened", ...crumpled] : ["ready", "removed"])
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
})
