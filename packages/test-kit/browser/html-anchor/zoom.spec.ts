import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { BrowserContext, CDPSession, Frame, Page } from "@playwright/test"
import { launchChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { startService } from "../../src/browser/service.ts"
import {
  drawnBoxes,
  edgeError,
  expectBadgesInFrame,
  expectFrameInCard,
  expectRowClearOfBar,
  expectRowInView,
  expectSolidBoxOn,
  isServeLine,
  layerVisible,
  missingBadge,
  rectOf,
  removeRow,
  restoreRow,
  tolerance,
  type DrawnBox,
  type ServeLine,
} from "./marks.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const extensionFolder = fileURLToPath(new URL("extension/", import.meta.url))
const zoomShot = fileURLToPath(new URL("../../../../docs/evidence/issue-53/anchor-zoom.png", import.meta.url))

interface HostPage {
  readonly page: Page
  readonly frame: Frame
  // the sandboxed srcdoc frame runs out of process in a headed chrome, so its drawn boxes are readable only through a session on the frame target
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
  await page.route(`${line.url}/probe/**`, (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
    return route.fulfill({ path: join(suiteFolder, name) })
  })
  await page.goto(`${line.url}/probe/index.html?token=${encodeURIComponent(line.token)}`)
  const frameElement = await page.locator("#keret").elementHandle()
  const frame = await frameElement.contentFrame()
  if (!frame) throw new Error("no content frame")
  const session = await context.newCDPSession(frame)
  const pageSession = await context.newCDPSession(page)
  return { page, frame, session, pageSession }
}

function setBrowserZoom(page: Page, factor: number): Promise<void> {
  return page.evaluate((value) => {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("invalid zoom factor")
    return new Promise<void>((resolve, reject) => {
      const answer = (event: MessageEvent<unknown>): void => {
        if (event.source !== window) return
        const data = event.data
        if (typeof data !== "object" || data === null || !("reviewDesk" in data)) return
        if (data.reviewDesk !== "zoom-set" && data.reviewDesk !== "zoom-failed") return
        window.removeEventListener("message", answer)
        if (data.reviewDesk === "zoom-set") resolve()
        else reject(new Error(String("error" in data ? data.error : undefined)))
      }
      window.addEventListener("message", answer)
      window.postMessage({ reviewDesk: "set-zoom", factor: value }, "*")
    })
  }, factor)
}

async function rowEdgeError(frame: Frame, session: CDPSession): Promise<number> {
  const rect = await rectOf(frame, "#sor-20")
  const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed && box.number === "1")
  return Math.min(...boxes.map((box) => edgeError(box, rect)))
}

async function boxOn(frame: Frame, session: CDPSession, selector: string): Promise<DrawnBox> {
  const rect = await rectOf(frame, selector)
  const box = (await drawnBoxes(session))
    .filter((item) => !item.dashed)
    .find((item) => edgeError(item, rect) <= tolerance)
  if (!box) throw new Error(`nincs rajzolt keret a következőn: ${selector}`)
  return box
}

function formatBox(box: DrawnBox): string {
  return `{left: ${String(box.left)}, top: ${String(box.top)}, width: ${String(box.width)}, height: ${String(box.height)}}`
}

async function recordZoomCase(name: string, frame: Frame, session: CDPSession, page: Page): Promise<void> {
  const viewportScale = await frame.evaluate(() => {
    if (window.visualViewport === null) throw new Error("no visual viewport in the frame")
    return window.visualViewport.scale
  })
  const devicePixelRatio = await frame.evaluate(() => window.devicePixelRatio)
  const cssZoom = await frame.evaluate(() =>
    document.body.style.zoom === "" ? 1 : Number(document.body.style.zoom)
  )
  const pageScale = await page.evaluate(() => {
    if (window.visualViewport === null) throw new Error("no visual viewport in the page")
    return window.visualViewport.scale
  })
  const fixedBox = await boxOn(frame, session, "#fejlec")
  const stickyBox = await boxOn(frame, session, "#ragados")
  test.info().annotations.push({
    type: "zoom-case",
    description:
      `${name}: visualViewport.scale ${String(viewportScale)}, devicePixelRatio ${String(devicePixelRatio)}, ` +
      `css zoom ${String(cssZoom)}, page visualViewport.scale ${String(pageScale)}, ` +
      `fixed box ${formatBox(fixedBox)}, sticky box ${formatBox(stickyBox)}`,
  })
}

test("holds the drawn box on the twentieth row at every browser zoom level", async () => {
  const service = await startService("packages/mark-engine/test/html-anchor/serve.ts")
  try {
    if (!isServeLine(service.line)) {
      throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    }
    const loaded = await launchChromeWithExtension(extensionFolder, 1)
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
      await session.send("Runtime.callFunctionOn", { objectId: object.objectId,
        functionDeclaration: "function(style) { this.setAttribute('style', style) }",
        arguments: [{ value: `${style}transform:translateX(1px)` }] })
      expect(await rowEdgeError(frame, session)).toBeGreaterThan(tolerance)
      await session.send("Runtime.callFunctionOn", { objectId: object.objectId,
        functionDeclaration: "function(style) { this.setAttribute('style', style) }", arguments: [{ value: style }] })
      const windowWidth = await page.evaluate(() => window.innerWidth)
      for (const level of [0.67, 0.9, 1.1, 1.25, 1.5, 2, 3]) {
        const percent = String(Math.round(level * 100))
        await setBrowserZoom(page, level)
        await expect.poll(() => frame.evaluate(() => window.innerWidth)).toBeGreaterThanOrEqual(389)
        await expect.poll(() => frame.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(390)
        await expect.poll(async () => Number(await page.locator("#mert-szelesseg").textContent()))
          .toBe(await frame.evaluate(() => window.innerWidth))
        await expect
          .poll(async () => Math.abs((await page.evaluate(() => window.innerWidth)) - windowWidth / level) <= 1, {
            message: `${percent} százalék: a böngésző nagyítása nem állt be`,
          })
          .toBe(true)
        await expectRowInView(
          frame,
          `${percent} százalék: a huszadik sor nem maradt a belső doboz látható részében`,
        )
        await expectSolidBoxOn(frame, session, "#sor-20")
        await expect
          .poll(() => rowEdgeError(frame, session), {
            message: `${percent} százalék: a rajzolt keret nem áll a huszadik sorra`,
          })
          .toBeLessThanOrEqual(tolerance)
        test.info().annotations.push({
          type: "browser-zoom",
          description: `${percent} percent: edge error ${String(await rowEdgeError(frame, session))} CSS px`,
        })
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
    const loaded = await launchChromeWithExtension(extensionFolder, 1)
    try {
      const { page, frame, session } = await openHost(loaded.context, service.line, {
        width: 1400,
        height: 1300,
      })
      expect(await page.evaluate(() => window.innerWidth)).toBe(1400)
      // the recentre of the page load can run against a transient narrow layout, so the row goes back into view before the checks
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await setBrowserZoom(page, 1.5)
      await expect
        .poll(async () => Math.abs((await page.evaluate(() => window.innerWidth)) - 1400 / 1.5) <= 1, {
          message: "az 150 százalékos nagyítás nem állt be",
        })
        .toBe(true)
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      const zoomedWidth = await frame.evaluate(() => window.innerWidth)
      await expect
        .poll(async () => Number(await page.locator("#mert-szelesseg").textContent()), {
          message: "a nézet nem a keretben mért szélességet rögzítette",
        })
        .toBe(zoomedWidth)
      await removeRow(frame)
      await expect(missingBadge(page, "Huszadik sor")).toBeVisible()
      await expect.poll(
        async () => (await drawnBoxes(session)).filter((box) => !box.dashed).length,
        { message: "az eltávolított sor rajza nem tűnt el" },
      ).toBe(3)
      await restoreRow(frame)
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expect(missingBadge(page, "Huszadik sor")).toBeHidden()
      // the frame of the picture is set to 390 CSS px, and at this zoom it fits inside its card
      await page.locator("#szelesseg-390").click()
      await expect(page.locator("#szelesseg-390")).toHaveAttribute("aria-pressed", "true")
      await expect.poll(() => frame.evaluate(() => window.innerWidth)).toBeGreaterThanOrEqual(389)
      await expect.poll(() => frame.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(390)
      await expect.poll(async () => Number(await page.locator("#mert-szelesseg").textContent()))
        .toBe(await frame.evaluate(() => window.innerWidth))
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectRowClearOfBar(frame)
      await expectFrameInCard(page)
      await expectBadgesInFrame(frame, session, "#fejlec")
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
    const loaded = await launchChromeWithExtension(extensionFolder, 1)
    try {
      const { page, frame, session, pageSession } = await openHost(loaded.context, service.line)
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")

      await frame.evaluate(() => {
        document.body.style.zoom = "1.3"
      })
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      await recordZoomCase("css zoom 1.3", frame, session, page)
      await frame.evaluate(() => {
        document.body.style.zoom = ""
      })
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")

      await pageSession.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 })
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              if (window.visualViewport === null) throw new Error("no visual viewport in the page")
              return window.visualViewport.scale
            }),
          {
            message: "az utánzott csippentés nem nagyította fel a lapot",
          },
        )
        .toBeGreaterThan(1.5)
      await expectSolidBoxOn(frame, session, "#sor-20")
      await recordZoomCase("emulated pinch 2", frame, session, page)
      await pageSession.send("Emulation.resetPageScaleFactor")

      const windowWidth = await page.evaluate(() => window.innerWidth)
      await setBrowserZoom(page, 1.5)
      await expect
        .poll(async () => Math.abs((await page.evaluate(() => window.innerWidth)) - windowWidth / 1.5) <= 1, {
          message: "a 150 százalékos nagyítás nem állt be",
        })
        .toBe(true)
      await frame.evaluate(() => {
        document.body.style.zoom = "1.3"
      })
      // a frame that the combined zoom pushed below the visible area redraws from the timer of the engine, not from animation frames
      await expectRowInView(frame, "a huszadik sor nem maradt a belső doboz látható részében")
      await expectSolidBoxOn(frame, session, "#sor-20")
      await expectSolidBoxOn(frame, session, "#fejlec")
      await expectSolidBoxOn(frame, session, "#ragados")
      await recordZoomCase("browser 150 percent with css zoom 1.3", frame, session, page)
    } finally {
      await loaded.close()
    }
  } finally {
    await service.stop()
  }
})
