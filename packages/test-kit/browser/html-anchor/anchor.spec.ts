import { assetUrl } from "../../../../scripts/browser/assets.ts"
import { rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { decodeSettings, evidence, options } from "./config.ts"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import {
  closeEdges,
  drawnBoxes,
  expectBadgesInFrame,
  expectFrameInCard,
  expectRowClipped,
  expectRowClearOfBar,
  expectSolidBoxOn,
  fixedBoxId,
  installSelectorLimits,
  isServeLine,
  missingBadge,
  openMarkFrame,
  recentreRow,
  rectOf,
  removeRow,
  restoreRow,
  scrollRowClearOfBar,
} from "./marks.ts"

const scrollShot = fileURLToPath(new URL("anchor-scroll.png", evidence))
const missingShot = fileURLToPath(new URL("anchor-missing.png", evidence))

test.use({ deviceScaleFactor: options.deviceScaleFactor })

test("follows the anchored twentieth row through scrolling, reflow, removal and restore", async ({ page }) => {
  const service = await startService("packages/mark-engine/test/html-anchor/serve.ts")
  try {
    if (!isServeLine(service.line)) {
      throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    }
    const { url, token } = service.line
    await page.route(`${url}/probe/**`, async (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ response: await route.fetch({ url: assetUrl("html-anchor", name) }) })
    })
    await page.setViewportSize(options.viewport)
    await installSelectorLimits(page, options)
    await page.goto(`${url}/probe/index.html?pick=1&token=${encodeURIComponent(token)}`)

    const { frame, session } = await openMarkFrame(page)

    const centerOf = (selector: string): Promise<{ x: number; y: number }> =>
      frame.evaluate((target) => {
        const element = document.querySelector(target)
        if (!(element instanceof HTMLElement)) throw new Error(`no element: ${target}`)
        const rect = element.getBoundingClientRect()
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      }, selector)

    const frameOrigin = async (): Promise<{ x: number; y: number }> => {
      const box = await page.locator("#keret").boundingBox()
      if (!box) throw new Error("no frame box")
      return { x: box.x, y: box.y }
    }

    const scrollDocument = (top: number) =>
      frame.evaluate((target) => {
        window.scrollTo(0, target)
      }, top)

    const scrollBox = (offset: number) =>
      frame.evaluate((delta) => {
        const box = document.getElementById("doboz")
        if (!(box instanceof HTMLElement)) throw new Error("no box")
        box.scrollTop += delta
      }, offset)

    const expectRowToClip = async (): Promise<void> => {
      const previousFixedBoxId = await fixedBoxId(session)
      await recentreRow(frame, 320)
      const outside = await frame.evaluate(() => {
        const box = document.getElementById("doboz")
        const row = document.getElementById("sor-20")
        if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement)) {
          throw new Error("no box or row")
        }
        const boxRect = box.getBoundingClientRect()
        const rowRect = row.getBoundingClientRect()
        return rowRect.bottom <= boxRect.top || rowRect.top >= boxRect.bottom
      })
      expect(outside).toBe(true)
      await expectRowClipped(frame, session, previousFixedBoxId)
      await expect(page.locator("#lista li", { hasText: "Huszadik sor" })).toHaveCount(1)
      await expect(missingBadge(page, "Huszadik sor")).toBeHidden()
    }

    await expect(page.locator("#lista li", { hasText: "Huszadik sor" })).toHaveCount(0)
    await page.locator("#kijeloles").click()
    await frame.locator("#sor-20").click()
    await expect(page.locator("#piszkozat")).toHaveText("#sor-20")
    await page.locator("#kijeloles").click()
    await expect(page.locator("#lista li", { hasText: "Huszadik sor" })).toHaveCount(1)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expectSolidBoxOn(frame, session, "#fejlec")
    await expectSolidBoxOn(frame, session, "#ragados")
    await expectSolidBoxOn(frame, session, "#kilogo", "#vago")
    expect((await rectOf(frame, "#vago")).height).toBeLessThan((await rectOf(frame, "#kilogo")).height)
    await expect(missingBadge(page, "Huszadik sor")).toBeHidden()

    const documentScroll = await frame.evaluate(() => window.scrollY)
    await scrollDocument(200)
    expect(await rendered(frame, () => frame.evaluate(() => window.scrollY), value => value !== documentScroll)).not.toBe(documentScroll)
    await expectSolidBoxOn(frame, session, "#sor-20")
    const boxScroll = await frame.locator("#doboz").evaluate((element) => element.scrollTop)
    await scrollBox(60)
    expect(await rendered(frame, () => frame.locator("#doboz").evaluate((element) => element.scrollTop), value => value !== boxScroll)).not.toBe(boxScroll)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expectSolidBoxOn(frame, session, "#fejlec")
    await expectSolidBoxOn(frame, session, "#ragados")
    await scrollRowClearOfBar(frame, 40)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expectRowClearOfBar(frame)
    await expectFrameInCard(page)
    await expectBadgesInFrame(frame, session)
    await page.screenshot({ path: scrollShot })

    await removeRow(frame)
    await expect(missingBadge(page, "Huszadik sor")).toBeVisible()
    expect(await rendered(frame, async () => (await drawnBoxes(session)).filter((box) => !box.dashed).length, matches(3)), "az eltávolított sor rajza nem tűnt el").toBe(3)
    await expectSolidBoxOn(frame, session, "#fejlec")
    await expectSolidBoxOn(frame, session, "#ragados")
    await expectSolidBoxOn(frame, session, "#kilogo", "#vago")
    await expectFrameInCard(page)
    await expectBadgesInFrame(frame, session)
    const missingBadgeBox = await missingBadge(page, "Huszadik sor").boundingBox()
    expect(missingBadgeBox).not.toBeNull()
    if (missingBadgeBox) {
      expect(missingBadgeBox.x + missingBadgeBox.width).toBeLessThanOrEqual(options.viewport.width)
      expect(missingBadgeBox.y + missingBadgeBox.height).toBeLessThanOrEqual(options.viewport.height)
    }
    await page.screenshot({ path: missingShot })
    await restoreRow(frame)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expect(missingBadge(page, "Huszadik sor")).toBeHidden()

    const shortHeight = (await rectOf(frame, "#sor-20")).height
    await page.locator("#keret").evaluate((element, width) => {
      element.style.width = width
    }, "520px")
    expect(await rendered(frame, async () => (await rectOf(frame, "#sor-20")).height, value => value > shortHeight), "az átrendeződés nem történt meg").toBeGreaterThan(shortHeight)
    await recentreRow(frame, 120)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expectSolidBoxOn(frame, session, "#fejlec")
    await expectSolidBoxOn(frame, session, "#ragados")
    await expectSolidBoxOn(frame, session, "#kilogo", "#vago")

    await expectRowToClip()
    await recentreRow(frame, 120)
    await expectSolidBoxOn(frame, session, "#sor-20")

    const originalHeight = (await rectOf(frame, "#sor-20")).height
    await frame.evaluate(() => {
      const row = document.getElementById("sor-20")
      if (!(row instanceof HTMLElement)) throw new Error("no row")
      const text = row.firstChild
      if (!(text instanceof Text)) throw new Error("no row text")
      text.data = "Huszadik sor másképp, csak a szöveg változott. ".repeat(5)
    })
    expect((await rectOf(frame, "#sor-20")).height).toBeGreaterThan(originalHeight)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expect(missingBadge(page, "Huszadik sor")).toBeHidden()
    await expectRowToClip()
    await recentreRow(frame, 120)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await removeRow(frame)
    await expect(missingBadge(page, "Huszadik sor")).toBeVisible()
    await restoreRow(frame)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expect(missingBadge(page, "Huszadik sor")).toBeHidden()

    // The host needs room below the frame and a list that remains readable there.
    const scrollLayout = await page.addStyleTag({ content: `
      main { padding-bottom: 100vh }
      .panel > section:first-child { position: fixed; top: 16px; width: 360px }
      .panel > section:nth-child(2) { grid-column: 2 }
    ` })
    const hostFrame = page.locator("#keret")
    const hostScroll = await page.evaluate(() => window.scrollY)
    const frameOutsideHost = () => hostFrame.evaluate((element) => element.getBoundingClientRect().bottom <= 0)
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight)
    })
    expect(await rendered(page, frameOutsideHost, matches(true))).toBe(true)
    await removeRow(frame)
    const badge = missingBadge(page, "Huszadik sor")
    await expect(badge).toHaveText("Most nem látszik")
    await expect(badge).toBeInViewport()
    expect(await frameOutsideHost()).toBe(true)
    await restoreRow(frame)
    await page.evaluate((top) => {
      window.scrollTo(0, top)
    }, hostScroll)
    await expect(hostFrame).toBeInViewport()
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expect(badge).toBeHidden()
    await scrollLayout.evaluate((style) => {
      style.parentNode?.removeChild(style)
    })

    await page.locator("#kijeloles").click()
    const origin = await frameOrigin()
    const dragRectOf = (start: { x: number; y: number }, end: { x: number; y: number }) => ({
      left: Math.min(start.x, end.x) - origin.x,
      top: Math.min(start.y, end.y) - origin.y,
      width: Math.abs(start.x - end.x),
      height: Math.abs(start.y - end.y),
    })
    const dragHasBox = async (rect: { left: number; top: number; width: number; height: number }) =>
      (await drawnBoxes(session)).some((box) => box.dashed && closeEdges(box, rect))

    const innerStart = { x: Math.round(origin.x + 250), y: Math.round(origin.y + 400) }
    const innerEnd = { x: Math.round(origin.x + 320), y: Math.round(origin.y + 500) }
    const innerRect = dragRectOf(innerStart, innerEnd)
    await page.mouse.move(innerStart.x, innerStart.y)
    await page.mouse.down()
    await page.mouse.move(innerEnd.x, innerEnd.y)
    expect(await rendered(frame, () => dragHasBox(innerRect), matches(true)), "a húzás közbeni piszkozat nem rajzolódott ki").toBe(true)

    const captured = await frame.evaluate(() => {
      for (let id = 1; id <= 10; id += 1) {
        if (document.documentElement.hasPointerCapture(id)) {
          document.documentElement.releasePointerCapture(id)
          return id
        }
      }
      return 0
    })
    expect(captured).toBeGreaterThan(0)
    const afterCancel = { x: innerEnd.x + 2, y: innerEnd.y + 2 }
    await page.mouse.move(afterCancel.x, afterCancel.y)
    expect(await rendered(frame, () => dragHasBox(innerRect), matches(false)), "a megszakított húzás piszkozata rajzolódva maradt").toBe(false)
    await page.mouse.up()
    await expect(page.locator("#piszkozat")).toHaveText("nincs")
    const hoverRect = await frame.evaluate(
      (point) => {
        const element = document.elementFromPoint(point.x, point.y)
        if (!(element instanceof HTMLElement)) throw new Error("no element under the pointer")
        const rect = element.getBoundingClientRect()
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      },
      { x: afterCancel.x - origin.x, y: afterCancel.y - origin.y },
    )
    expect(await rendered(frame, async () => {
      const dashed = (await drawnBoxes(session)).filter((box) => box.dashed)
      const first = dashed[0]
      return dashed.length === 1 && first !== undefined && closeEdges(first, hoverRect)
    }, matches(true)), "a megszakított húzás után nem csak a lebegő körvonal maradt").toBe(true)

    const pressPoint = { x: Math.round(origin.x + 250), y: Math.round(origin.y + 600) }
    const insidePoint = { x: pressPoint.x - 20, y: pressPoint.y + 20 }
    const insideRect = dragRectOf(pressPoint, insidePoint)
    const outsidePoint = { x: 200, y: 700 }
    await page.evaluate(() => {
      window.addEventListener("pointerup", (event) => {
        if (event.isTrusted) document.documentElement.dataset.hostPointerUp = "true"
      }, { once: true })
    })
    await page.mouse.move(pressPoint.x, pressPoint.y)
    await page.mouse.down()
    // Let Chrome activate pointer capture in the child renderer before the pointer crosses into the host.
    await page.mouse.move(insidePoint.x, insidePoint.y)
    expect(await rendered(frame, () => dragHasBox(insideRect), matches(true)), "the drag did not start inside the frame before crossing into the host").toBe(true)
    await page.mouse.move(outsidePoint.x, outsidePoint.y)
    await page.mouse.up()
    await expect(page.locator("html"), "the host must receive the release outside the frame")
      .toHaveAttribute("data-host-pointer-up", "true")
    await expect(page.locator("#piszkozat")).toHaveText("nincs")

    const back = await centerOf("#fejlec")
    await page.mouse.move(Math.round(origin.x + back.x), Math.round(origin.y + back.y))
    const backRect = await rectOf(frame, "#fejlec")
    expect(await rendered(frame, async () => {
      const dashed = (await drawnBoxes(session)).filter((box) => box.dashed)
      const first = dashed[0]
      return dashed.length === 1 && first !== undefined && closeEdges(first, backRect)
    }, matches(true)), "gomb nélküli visszatérés után rajzolt piszkozat maradt").toBe(true)
    await expect(page.locator("#piszkozat")).toHaveText("nincs")

    await page.mouse.move(pressPoint.x, pressPoint.y)
    await page.mouse.down()
    await page.mouse.move(insidePoint.x, insidePoint.y)
    await page.mouse.up()
    await expect(page.locator("#piszkozat")).not.toHaveText("nincs")
    expect(await rendered(frame, () => dragHasBox(insideRect), matches(false))).toBe(false)

    await page.locator("#kijeloles").click()
    expect(await rendered(frame, async () => (await drawnBoxes(session)).filter((box) => box.dashed).length, matches(0)), "a kijelölés kikapcsolása után körvonal maradt").toBe(0)
    await expectSolidBoxOn(frame, session, "#sor-20")
    await expectSolidBoxOn(frame, session, "#fejlec")
    await expectSolidBoxOn(frame, session, "#ragados")
    await expectSolidBoxOn(frame, session, "#kilogo", "#vago")
  } finally {
    await service.stop()
  }
})

test("accepts only draft selectors inside the configured inclusive range", async ({ page }) => {
  const limits = decodeSettings({ ...options, minSelectorLength: 2, maxSelectorLength: 3 })
  await installSelectorLimits(page, limits)
  await page.route("http://fixture.invalid/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/keret") return route.fulfill({ body: "" })
    return route.fulfill({ response: await route.fetch({ url: assetUrl("html-anchor", path === "/app.js" ? "app.js" : "index.html") }) })
  })
  await page.goto("http://fixture.invalid/index.html")
  const drafts = await page.evaluate(() => {
    const frame = document.querySelector("iframe")
    const draft = document.querySelector("#piszkozat")
    if (!frame || !draft) throw new Error("Missing draft fixture")
    const rect = { x: 0, y: 0, w: 1, h: 1 }
    return ["ab", "x", "abc", "abcd"].map((selector) => {
      window.dispatchEvent(new MessageEvent("message", {
        source: frame.contentWindow,
        data: { desk: "draft", token: "", anchor: { selector, text: "" }, width: 1, view: rect, ...rect },
      }))
      return draft.textContent
    })
  })
  expect(drafts).toEqual(["ab", "ab", "abc", "abc"])
})
