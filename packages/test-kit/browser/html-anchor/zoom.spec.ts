import { assetUrl } from "../../../../scripts/browser/assets.ts"
import { rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { evidence, options } from "./config.ts"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { BrowserContext, CDPSession, Frame, Page } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import {
  drawnBoxes,
  edgeError,
  expectBadgesInFrame,
  expectFrameInCard,
  expectRowClearOfBar,
  expectRowInView,
  expectSolidBoxOn,
  intersect,
  installSelectorLimits,
  isServeLine,
  layerVisible,
  missingBadge,
  openMarkFrame,
  rectOf,
  removeRow,
  restoreRow,
  scrollRowClearOfBar,
  tolerance,
  type ElementRect,
  type ServeLine,
} from "./marks.ts"

const extensionFolder = fileURLToPath(new URL("extension/", import.meta.url))
const zoomShot = fileURLToPath(new URL("anchor-zoom.png", evidence))

interface HostPage {
  readonly page: Page
  readonly frame: Frame
  readonly session: CDPSession
  readonly pageSession: CDPSession
}

async function openHost(
  context: BrowserContext,
  line: ServeLine,
  viewport?: { width: number; height: number }
): Promise<HostPage> {
  const page = await context.newPage()
  if (viewport) await page.setViewportSize(viewport)
  await page.route(`${line.url}/probe/**`, async (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
    return route.fulfill({ response: await route.fetch({ url: assetUrl("html-anchor", name) }) })
  })
  await installSelectorLimits(page, options)
  await page.goto(`${line.url}/probe/index.html?token=${encodeURIComponent(line.token)}`)
  const { frame, session } = await openMarkFrame(page)
  const pageSession = await context.newCDPSession(page)
  return { page, frame, session, pageSession }
}

function setBrowserZoom(page: Page, factor: number): Promise<void> {
  return page.evaluate((value) => {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("invalid zoom factor")
    const origin = window.location.origin
    return new Promise<void>((resolve, reject) => {
      const answer = (event: MessageEvent<unknown>): void => {
        if (event.source !== window || event.origin !== origin) return
        const data = event.data
        if (typeof data !== "object" || data === null || !("reviewDesk" in data) ||
          !("factor" in data) || data.factor !== value) return
        if (data.reviewDesk === "zoom-set") {
          window.removeEventListener("message", answer)
          resolve()
        } else if (data.reviewDesk === "zoom-failed" && "error" in data && typeof data.error === "string") {
          window.removeEventListener("message", answer)
          reject(new Error(data.error))
        }
      }
      window.addEventListener("message", answer)
      window.postMessage({ reviewDesk: "set-zoom", factor: value }, origin)
    })
  }, factor)
}

async function rowEdgeError(frame: Frame, session: CDPSession): Promise<number> {
  const rect = await rectOf(frame, "#sor-20")
  const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed && box.number === "1")
  return Math.min(...boxes.map((box) => edgeError(box, rect)))
}

function formatBox(box: ElementRect): string {
  return `{left: ${String(box.left)}, top: ${String(box.top)}, width: ${String(box.width)}, height: ${String(box.height)}}`
}

function recordMeasurement(type: string, description: string): void {
  test.info().annotations.push({ type, description })
  console.log(`${type}: ${description}`)
}

async function recordZoomCase(name: string, { frame, session, page }: HostPage, expectedCssZoom: number): Promise<void> {
  const viewportScale = await frame.evaluate(() => {
    if (window.visualViewport === null) throw new Error("no visual viewport in the frame")
    return window.visualViewport.scale
  })
  const devicePixelRatio = await frame.evaluate(() => window.devicePixelRatio)
  const cssZoom = await frame.evaluate(() => Number(getComputedStyle(document.body).zoom))
  expect(cssZoom).toBeCloseTo(expectedCssZoom)
  const host = await page.locator("#keret").evaluate((element) => {
    const viewport = window.visualViewport
    if (!viewport) throw new Error("no visual viewport in the page")
    const { left, top, width, height } = element.getBoundingClientRect()
    return {
      frame: { left, top, width, height },
      viewport: { left: viewport.offsetLeft, top: viewport.offsetTop, width: viewport.width, height: viewport.height },
      scale: viewport.scale,
    }
  })
  const child = await frame.evaluate(() => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }))
  const viewportInFrame = { ...host.viewport, left: host.viewport.left - host.frame.left, top: host.viewport.top - host.frame.top }
  const clip = intersect({
    ...child,
    width: Math.min(child.width, host.frame.width),
    height: Math.min(child.height, host.frame.height),
  }, viewportInFrame)
  if (!clip) throw new Error("frame is outside the host visual viewport")
  const boxes = await drawnBoxes(session)
  const visibleBox = async (selector: string, number: string): Promise<ElementRect> => {
    const box = boxes.find((item) => item.number === number)
    if (!box) throw new Error(`no numbered overlay for ${selector}`)
    const visible = intersect(box, clip)
    if (!visible) throw new Error(`overlay is outside the visual viewport: ${selector}`)
    expect(edgeError(visible, box), `${selector} is clipped by the frame or host visual viewport`).toBeLessThanOrEqual(tolerance)
    expect(edgeError(box, await rectOf(frame, selector))).toBeLessThanOrEqual(tolerance)
    return box
  }
  await visibleBox("#sor-20", "1")
  const fixedBox = await visibleBox("#fejlec", "2")
  const stickyBox = await visibleBox("#ragados", "3")
  recordMeasurement("zoom-case",
    `${name}: visualViewport.scale ${String(viewportScale)}, devicePixelRatio ${String(devicePixelRatio)}, ` +
    `css zoom ${String(cssZoom)}, page visualViewport.scale ${String(host.scale)}, ` +
    `fixed box ${formatBox(fixedBox)}, sticky box ${formatBox(stickyBox)}`
  )
}

test("holds the drawn box on the twentieth row at every browser zoom level", async () => {
  const service = await startService("packages/mark-engine/test/html-anchor/serve.ts")
  try {
    if (!isServeLine(service.line)) {
      throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    }
    const loaded = await launchChromeWithExtension(extensionFolder, options.deviceScaleFactor)
    try {
      const { page, frame, session } = await openHost(loaded.context, service.line)
      // a fixed frame width keeps the layout identical at every level, so each check measures the zoom alone
      await page.locator("#szelesseg-390").click()
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await frame.evaluate(() => {
        const layer = document.querySelector("desk-marks-layer")
        if (!(layer instanceof HTMLElement)) throw new Error("no layer")
        layer.style.visibility = "hidden"
      })
      expect(await layerVisible(frame)).toBe(false)
      await frame.evaluate(() => {
        const layer = document.querySelector("desk-marks-layer")
        if (!(layer instanceof HTMLElement)) throw new Error("no layer")
        layer.style.visibility = ""
      })
      await frame.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
      }))
      const tree = await session.send("DOM.getDocument", { depth: -1, pierce: true })
      const layer = tree.root.children?.flatMap((node) => node.children ?? [])
        .find((node) => node.nodeName === "DESK-MARKS-LAYER")
      const overlay = layer?.shadowRoots?.[0]?.children?.find((node) =>
        node.children?.some((child) => child.children?.some((text) => text.nodeValue === "1"))
      )
      if (!overlay) throw new Error("no numbered row overlay")
      const styleIndex = overlay.attributes?.indexOf("style") ?? -1
      const style = overlay.attributes?.[styleIndex + 1]
      if (!style || styleIndex < 0) throw new Error("no overlay style")
      const { object } = await session.send("DOM.resolveNode", { backendNodeId: overlay.backendNodeId })
      if (!object.objectId) throw new Error("no overlay object")
      const moveBadge = (translate: string) => session.send("Runtime.callFunctionOn", {
        objectId: object.objectId,
        functionDeclaration: "function(translate) { this.querySelector('span').style.translate = translate }",
        arguments: [{ value: translate }],
      })
      await moveBadge("-100px")
      await expect.soft(expectBadgesInFrame(frame, session)).rejects.toThrow("badge 1 is clipped")
      await moveBadge("")
      await session.send("Runtime.callFunctionOn", { objectId: object.objectId,
        functionDeclaration: "function(style) { this.setAttribute('style', style) }",
        arguments: [{ value: `${style}transform:translateX(1px)` }] })
      expect(await rowEdgeError(frame, session)).toBeGreaterThan(tolerance)
      await session.send("Runtime.callFunctionOn", { objectId: object.objectId,
        functionDeclaration: "function(style) { this.setAttribute('style', style) }", arguments: [{ value: style }] })
      await page.evaluate(() => {
        const post = window.postMessage.bind(window)
        const probe = document.documentElement.dataset
        window.postMessage = (data: unknown, target?: string | WindowPostMessageOptions, transfer?: Transferable[]) => {
          if (typeof data === "object" && data !== null && "reviewDesk" in data && data.reviewDesk === "set-zoom") {
            window.postMessage = post
            probe.zoomTargetOrigin = typeof target === "string" ? target : target?.targetOrigin
            post({ reviewDesk: "zoom-failed", factor: 0.5, error: "stale zoom reply" }, window.location.origin)
          }
          if (typeof target === "string") post(data, target, transfer)
          else post(data, target)
        }
      })
      await expect.soft(setBrowserZoom(page, 1)).resolves.toBeUndefined()
      expect.soft(await page.locator("html").getAttribute("data-zoom-target-origin")).toBe(service.line.url)
      const windowWidth = await page.evaluate(() => window.innerWidth)
      for (const level of options.zoomLevels) {
        const percent = String(Math.round(level * 100))
        await setBrowserZoom(page, level)
        // A fixed-width child can still report its previous scale after the parent resizes.
        await frame.evaluate((ratio) => {
          const resolution = matchMedia(`(resolution: ${String(ratio)}dppx)`)
          if (resolution.matches) return
          return new Promise<void>((resolve) => {
            resolution.addEventListener("change", () => { resolve() }, { once: true })
          })
        }, level * options.deviceScaleFactor)
        const target = windowWidth / level
        const sample = await rendered(page, async () => ({
          viewport: await page.evaluate(() => window.innerWidth),
          width: await frame.evaluate(() => window.innerWidth),
          reported: await page.locator("#mert-szelesseg").textContent(),
        }), ({ viewport, width, reported }) =>
          Math.abs(viewport - target) <= options.widthTolerancePx &&
          width >= options.minFrameWidthPx && width <= options.maxFrameWidthPx && reported === String(width))
        expect(Math.abs(sample.viewport - target), `${percent} százalék: a böngésző nagyítása nem állt be`)
          .toBeLessThanOrEqual(options.widthTolerancePx)
        expect(sample.width).toBeGreaterThanOrEqual(options.minFrameWidthPx)
        expect(sample.width).toBeLessThanOrEqual(options.maxFrameWidthPx)
        expect(sample.reported).toBe(String(sample.width))
        await expectRowInView(
          frame,
          `${percent} százalék: a huszadik sor nem maradt a belső doboz látható részében`,
        )
        await expectSolidBoxOn(frame, session, "#sor-20")
        expect(await rendered(frame, () => rowEdgeError(frame, session), value => value <= tolerance), `${percent} százalék: a rajzolt keret nem áll a huszadik sorra`)
          .toBeLessThanOrEqual(tolerance)
        recordMeasurement("browser-zoom", `${percent} percent: edge error ${String(await rowEdgeError(frame, session))} CSS px`)
      }
    } finally {
      await loaded.close()
    }
  } finally {
    await service.stop()
  }
})

test("follows the reflowed row in the fit view at 150 percent zoom and takes the zoom picture", async () => {
  const service = await startService("packages/mark-engine/test/html-anchor/serve.ts")
  try {
    if (!isServeLine(service.line)) {
      throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    }
    const loaded = await launchChromeWithExtension(extensionFolder, options.deviceScaleFactor)
    try {
      const { page, frame, session } = await openHost(loaded.context, service.line, options.viewport)
      expect(await page.evaluate(() => window.innerWidth)).toBe(options.viewport.width)
      const fit = page.locator("#szelesseg-illesztes")
      await expect(fit).toHaveAttribute("aria-pressed", "true")
      // Reserve space above the target so wrapping preceding rows cannot scroll it out during zoom.
      const reservedRows = await frame.addStyleTag({ content: "#doboz > p:nth-of-type(-n+19) { min-height: 60px }" })
      await scrollRowClearOfBar(frame, 40)
      await expectSolidBoxOn(frame, session, "#sor-20")
      const originalWidth = await frame.evaluate(() => window.innerWidth)
      const originalRow = await rectOf(frame, "#sor-20")
      await setBrowserZoom(page, 1.5)
      expect(await rendered(page, async () => Math.abs((await page.evaluate(() => window.innerWidth)) - options.viewport.width / 1.5) <= options.widthTolerancePx, matches(true)), "az 150 százalékos nagyítás nem állt be")
        .toBe(true)
      await expect(fit).toHaveAttribute("aria-pressed", "true")
      expect(await rendered(frame, () => frame.evaluate(() => window.innerWidth), value => value < originalWidth)).toBeLessThan(originalWidth)
      expect(await rendered(frame, async () => (await rectOf(frame, "#sor-20")).height, value => value > originalRow.height)).toBeGreaterThan(originalRow.height)
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      await expectRowClearOfBar(frame)
      const zoomedWidth = await frame.evaluate(() => window.innerWidth)
      expect(await rendered(page, async () => Number(await page.locator("#mert-szelesseg").textContent()), matches(zoomedWidth)), "a nézet nem a keretben mért szélességet rögzítette")
        .toBe(zoomedWidth)
      const zoomedRow = await rectOf(frame, "#sor-20")
      recordMeasurement("fit-zoom",
        `frame width ${String(originalWidth)} to ${String(zoomedWidth)} CSS px, row height ${String(originalRow.height)} to ${String(zoomedRow.height)} CSS px`
      )
      await removeRow(frame)
      await expect(missingBadge(page, "Huszadik sor")).toBeVisible()
      expect(await rendered(frame, async () => (await drawnBoxes(session)).filter((box) => !box.dashed).length, matches(3)), "az eltávolított sor rajza nem tűnt el").toBe(3)
      await restoreRow(frame)
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expect(missingBadge(page, "Huszadik sor")).toBeHidden()
      await reservedRows.evaluate((style) => {
        style.parentNode?.removeChild(style)
      })
      // Fit must derive the evidence width from its container.
      await page.addStyleTag({ content: 'section[aria-label="A jelölt oldal"] { width: 422px }' })
      await expect(fit).toHaveAttribute("aria-pressed", "true")
      expect(await rendered(frame, () => frame.evaluate(() => window.innerWidth), value => value >= options.minFrameWidthPx)).toBeGreaterThanOrEqual(options.minFrameWidthPx)
      expect(await rendered(frame, () => frame.evaluate(() => window.innerWidth), value => value <= options.maxFrameWidthPx)).toBeLessThanOrEqual(options.maxFrameWidthPx)
      expect(await rendered(page, async () => Number(await page.locator("#mert-szelesseg").textContent()), matches(await frame.evaluate(() => window.innerWidth))))
        .toBe(await frame.evaluate(() => window.innerWidth))
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectRowClearOfBar(frame)
      await expectFrameInCard(page)
      await expectBadgesInFrame(frame, session)
      recordMeasurement("fit-evidence", `measured frame width ${String(await frame.evaluate(() => window.innerWidth))} CSS px`)
      await page.screenshot({ path: zoomShot })
    } finally {
      await loaded.close()
    }
  } finally {
    await service.stop()
  }
})

test("holds the drawn box under a css zoom, an emulated pinch and their combination", async () => {
  const service = await startService("packages/mark-engine/test/html-anchor/serve.ts")
  try {
    if (!isServeLine(service.line)) {
      throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    }
    const loaded = await launchChromeWithExtension(extensionFolder, options.deviceScaleFactor)
    try {
      const host = await openHost(loaded.context, service.line, options.pinchViewport)
      const { page, frame, session, pageSession } = host
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")

      await frame.evaluate(() => {
        document.body.style.zoom = "1.3"
      })
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      await recordZoomCase("css zoom 1.3", host, 1.3)
      await frame.evaluate(() => {
        document.body.style.zoom = ""
      })
      // The fixed width keeps the header and the full row inside the halved visual viewport.
      await page.locator("#szelesseg-390").click()
      expect(await rendered(frame, () => frame.evaluate(() => window.innerWidth), matches(390))).toBe(390)
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")

      await pageSession.send("Emulation.setPageScaleFactor", { pageScaleFactor: options.pinchScale })
      expect(await rendered(page, () =>
            page.evaluate(() => {
              if (window.visualViewport === null) throw new Error("no visual viewport in the page")
              return window.visualViewport.scale
            }), value => typeof value === "number" && Math.abs(value - options.pinchScale) < 0.5 * 10 ** -2), "az utánzott csippentés nem nagyította fel a lapot")
        .toBeCloseTo(options.pinchScale)
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      await recordZoomCase(`emulated pinch ${String(options.pinchScale)}`, host, 1)
      await pageSession.send("Emulation.setPageScaleFactor", { pageScaleFactor: options.resetScale })
      expect(await rendered(page, () => page.evaluate(() => window.visualViewport?.scale), value => typeof value === "number" && Math.abs(value - options.resetScale) < 0.5 * 10 ** -2)).toBeCloseTo(options.resetScale)
      recordMeasurement("pinch-reset", `page visualViewport.scale ${String(await page.evaluate(() => window.visualViewport?.scale))}`)
      await page.locator("#szelesseg-illesztes").click()

      const windowWidth = await page.evaluate(() => window.innerWidth)
      await setBrowserZoom(page, 1.5)
      expect(await rendered(page, async () => Math.abs((await page.evaluate(() => window.innerWidth)) - windowWidth / 1.5) <= options.widthTolerancePx, matches(true)), "a 150 százalékos nagyítás nem állt be")
        .toBe(true)
      await frame.evaluate(() => {
        document.body.style.zoom = "1.3"
      })
      await page.locator("#keret").evaluate((element) => {
        element.scrollIntoView({ block: "start" })
      })
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      await recordZoomCase("browser 150 percent with css zoom 1.3", host, 1.3)
    } finally {
      await loaded.close()
    }
  } finally {
    await service.stop()
  }
})
