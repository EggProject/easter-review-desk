import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const scrollShot = fileURLToPath(new URL("../../../../docs/evidence/issue-53/anchor-scroll.png", import.meta.url))
const missingShot = fileURLToPath(new URL("../../../../docs/evidence/issue-53/anchor-missing.png", import.meta.url))

interface ServeLine {
  readonly url: string
  readonly token: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  const field = (name: string): unknown => entries.find(([key]) => key === name)?.[1]
  const url = field("url")
  const token = field("token")
  return (
    typeof url === "string" &&
    typeof token === "string" &&
    /^[0-9a-f]{32}$/.test(token)
  )
}

interface ElementRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface DrawnBox extends ElementRect {
  readonly dashed: boolean
}

interface CdpNode {
  readonly nodeName: string
  readonly attributes?: string[]
  readonly children?: CdpNode[]
  readonly shadowRoots?: CdpNode[]
  readonly contentDocument?: CdpNode
}

const tolerance = 0.03

function closeEdges(box: ElementRect, rect: ElementRect): boolean {
  return (
    Math.abs(box.left - rect.left) <= tolerance &&
    Math.abs(box.top - rect.top) <= tolerance &&
    Math.abs(box.left + box.width - (rect.left + rect.width)) <= tolerance &&
    Math.abs(box.top + box.height - (rect.top + rect.height)) <= tolerance
  )
}

function intersect(rect: ElementRect, clip: ElementRect): ElementRect | null {
  const left = Math.max(rect.left, clip.left)
  const top = Math.max(rect.top, clip.top)
  const right = Math.min(rect.left + rect.width, clip.left + clip.width)
  const bottom = Math.min(rect.top + rect.height, clip.top + clip.height)
  if (right <= left || bottom <= top) return null
  return { left, top, width: right - left, height: bottom - top }
}

function styleOf(node: CdpNode): string | undefined {
  const attributes = node.attributes
  if (!attributes) return undefined
  for (let index = 0; index + 1 < attributes.length; index += 2) {
    if (attributes[index] === "style") return attributes[index + 1]
  }
  return undefined
}

function drawnFrom(style: string): DrawnBox | null {
  const properties = new Map<string, string>()
  for (const part of style.split(";")) {
    const separator = part.indexOf(":")
    if (separator === -1) continue
    properties.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim())
  }
  if (properties.get("box-sizing") !== "border-box") return null
  const edge = (name: string): number | undefined => {
    const value = properties.get(name)
    if (value === undefined || !value.endsWith("px")) return undefined
    return Number(value.slice(0, -2))
  }
  const left = edge("left")
  const top = edge("top")
  const width = edge("width")
  const height = edge("height")
  if (left === undefined || top === undefined || width === undefined || height === undefined) {
    return null
  }
  return { dashed: properties.get("border")?.includes("dashed") === true, left, top, width, height }
}

function collectBoxes(node: CdpNode, into: DrawnBox[]): void {
  const style = node.nodeName === "DIV" ? styleOf(node) : undefined
  const box = style === undefined ? null : drawnFrom(style)
  if (box) into.push(box)
  for (const child of node.children ?? []) collectBoxes(child, into)
  for (const root of node.shadowRoots ?? []) collectBoxes(root, into)
  if (node.contentDocument) collectBoxes(node.contentDocument, into)
}

test("follows the anchored twentieth row through scrolling, reflow, removal and restore", async ({ page }) => {
  const service = await startService("packages/mark-engine/test/html-anchor/serve.ts")
  try {
    if (!isServeLine(service.line)) {
      throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    }
    const { url, token } = service.line
    await page.route(`${url}/probe/**`, (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ path: join(suiteFolder, name) })
    })
    await page.setViewportSize({ width: 1400, height: 1300 })
    await page.goto(`${url}/probe/index.html?token=${encodeURIComponent(token)}`)

    const frameElement = await page.locator("#keret").elementHandle()
    const frame = await frameElement.contentFrame()
    if (!frame) throw new Error("no content frame")
    const session = await page.context().newCDPSession(page)

    const drawnBoxes = async (): Promise<DrawnBox[]> => {
      const tree = await session.send("DOM.getDocument", { depth: -1, pierce: true })
      const boxes: DrawnBox[] = []
      collectBoxes(tree.root, boxes)
      return boxes
    }

    const rectOf = (selector: string): Promise<ElementRect> =>
      frame.evaluate((target) => {
        const element = document.querySelector(target)
        if (!(element instanceof HTMLElement)) throw new Error(`no element: ${target}`)
        const rect = element.getBoundingClientRect()
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      }, selector)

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

    const layerVisible = (): Promise<boolean> =>
      frame.evaluate(() => {
        const layer = document.querySelector("desk-marks-layer")
        return layer instanceof HTMLElement && layer.style.opacity !== "0"
      })

    const expectSolidBoxOn = async (selector: string, clip?: string): Promise<void> => {
      await expect.poll(
        async () => {
          const rect = await rectOf(selector)
          const expected = clip === undefined ? rect : intersect(rect, await rectOf(clip))
          if (expected === null) return false
          const boxes = (await drawnBoxes()).filter((box) => !box.dashed)
          return (await layerVisible()) && boxes.some((box) => closeEdges(box, expected))
        },
        { message: `a rajzolt keret nem áll a következő elemre: ${selector}` },
      ).toBe(true)
    }

    const expectNoSolidBoxOn = async (selector: string): Promise<void> => {
      await expect.poll(
        async () => {
          const rect = await rectOf(selector)
          const boxes = (await drawnBoxes()).filter((box) => !box.dashed)
          return boxes.some((box) => closeEdges(box, rect))
        },
        { message: `a következő elemre rajzolt keret nem tűnt el: ${selector}` },
      ).toBe(false)
    }

    const badgeOf = (note: string) =>
      page.locator("#lista li", { hasText: note }).locator(".nem-latszik")

    const removeRow = () =>
      frame.evaluate(() => {
        const row = document.getElementById("sor-20")
        if (!(row instanceof HTMLElement)) throw new Error("no row")
        const stash = document.createElement("template")
        stash.id = "sor-tarolo"
        stash.content.appendChild(row)
        document.body.appendChild(stash)
      })

    const restoreRow = () =>
      frame.evaluate(() => {
        const stash = document.getElementById("sor-tarolo")
        if (!(stash instanceof HTMLTemplateElement)) throw new Error("no stash")
        const row = stash.content.firstElementChild
        if (!(row instanceof HTMLElement)) throw new Error("no stashed row")
        const next = document.getElementById("sor-21")
        const holder = document.getElementById("doboz")
        if (next instanceof HTMLElement) next.before(row)
        else if (holder instanceof HTMLElement) holder.appendChild(row)
        else throw new Error("no holder")
        stash.remove()
      })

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

    const recentreBox = () =>
      frame.evaluate(() => {
        const box = document.getElementById("doboz")
        const row = document.getElementById("sor-20")
        if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement)) {
          throw new Error("no box or row")
        }
        box.scrollTop = row.offsetTop - box.offsetTop - 120
      })

    const scrollRowOut = () =>
      frame.evaluate(() => {
        const box = document.getElementById("doboz")
        const row = document.getElementById("sor-20")
        if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement)) {
          throw new Error("no box or row")
        }
        box.scrollTop = row.offsetTop - box.offsetTop - 320
      })

    const expectRowOutsideBox = async (): Promise<void> => {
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
    }

    await expectSolidBoxOn("#sor-20")
    await expectSolidBoxOn("#fejlec")
    await expectSolidBoxOn("#ragados")
    await expectSolidBoxOn("#kilogo", "#vago")
    expect((await rectOf("#vago")).height).toBeLessThan((await rectOf("#kilogo")).height)
    await expect(badgeOf("Huszadik sor")).toBeHidden()

    await scrollDocument(200)
    await expectSolidBoxOn("#sor-20")
    await scrollBox(60)
    await expectSolidBoxOn("#sor-20")
    await expectSolidBoxOn("#fejlec")
    await expectSolidBoxOn("#ragados")
    await page.screenshot({ path: scrollShot })

    await removeRow()
    await expect(badgeOf("Huszadik sor")).toBeVisible()
    await expect.poll(
      async () => (await drawnBoxes()).filter((box) => !box.dashed).length,
      { message: "az eltávolított sor rajza nem tűnt el" },
    ).toBe(3)
    await expectSolidBoxOn("#fejlec")
    await expectSolidBoxOn("#ragados")
    await expectSolidBoxOn("#kilogo", "#vago")
    await page.screenshot({ path: missingShot })
    await restoreRow()
    await expectSolidBoxOn("#sor-20")
    await expect(badgeOf("Huszadik sor")).toBeHidden()

    const shortHeight = (await rectOf("#sor-20")).height
    await page.locator("#keret").evaluate((element, width) => {
      element.style.width = width
    }, "520px")
    await expect.poll(async () => (await rectOf("#sor-20")).height, {
      message: "az átrendeződés nem történt meg",
    }).toBeGreaterThan(shortHeight)
    await recentreBox()
    await expectSolidBoxOn("#sor-20")
    await expectSolidBoxOn("#fejlec")
    await expectSolidBoxOn("#ragados")
    await expectSolidBoxOn("#kilogo", "#vago")

    await scrollRowOut()
    await expectRowOutsideBox()
    await expectNoSolidBoxOn("#sor-20")
    await expect(badgeOf("Huszadik sor")).toBeHidden()
    await recentreBox()
    await expectSolidBoxOn("#sor-20")

    await frame.evaluate(() => {
      const row = document.getElementById("sor-20")
      if (!(row instanceof HTMLElement)) throw new Error("no row")
      row.textContent = "Huszadik sor másképp, csak a szöveg változott."
    })
    await expectSolidBoxOn("#sor-20")
    await expect(badgeOf("Huszadik sor")).toBeHidden()
    await scrollRowOut()
    await expectRowOutsideBox()
    await expectNoSolidBoxOn("#sor-20")
    await expect(badgeOf("Huszadik sor")).toBeHidden()
    await recentreBox()
    await expectSolidBoxOn("#sor-20")
    await removeRow()
    await expect(badgeOf("Huszadik sor")).toBeVisible()
    await restoreRow()
    await expectSolidBoxOn("#sor-20")
    await expect(badgeOf("Huszadik sor")).toBeHidden()

    await page.locator("#kijeloles").click()
    const origin = await frameOrigin()
    const dragRectOf = (start: { x: number; y: number }, end: { x: number; y: number }): ElementRect => ({
      left: Math.min(start.x, end.x) - origin.x,
      top: Math.min(start.y, end.y) - origin.y,
      width: Math.abs(start.x - end.x),
      height: Math.abs(start.y - end.y),
    })
    const dragHasBox = async (rect: ElementRect): Promise<boolean> =>
      (await drawnBoxes()).some((box) => box.dashed && closeEdges(box, rect))

    const innerStart = { x: Math.round(origin.x + 250), y: Math.round(origin.y + 400) }
    const innerEnd = { x: Math.round(origin.x + 320), y: Math.round(origin.y + 500) }
    const innerRect = dragRectOf(innerStart, innerEnd)
    await page.mouse.move(innerStart.x, innerStart.y)
    await page.mouse.down()
    await page.mouse.move(innerEnd.x, innerEnd.y)
    await expect.poll(() => dragHasBox(innerRect), {
      message: "a húzás közbeni piszkozat nem rajzolódott ki",
    }).toBe(true)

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
    await expect.poll(() => dragHasBox(innerRect), {
      message: "a megszakított húzás piszkozata rajzolódva maradt",
    }).toBe(false)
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
    await expect.poll(async () => {
      const dashed = (await drawnBoxes()).filter((box) => box.dashed)
      const first = dashed[0]
      return dashed.length === 1 && first !== undefined && closeEdges(first, hoverRect)
    }, {
      message: "a megszakított húzás után nem csak a lebegő körvonal maradt",
    }).toBe(true)

    const pressPoint = { x: Math.round(origin.x + 250), y: Math.round(origin.y + 600) }
    const outsidePoint = { x: 200, y: 700 }
    const outsideRect = dragRectOf(pressPoint, outsidePoint)
    await page.mouse.move(pressPoint.x, pressPoint.y)
    await page.mouse.down()
    await page.mouse.move(outsidePoint.x, outsidePoint.y)
    await page.mouse.up()
    await expect(page.locator("#piszkozat")).not.toHaveText("nincs")
    await expect.poll(() => dragHasBox(outsideRect), {
      message: "a kereten kívül elengedett piszkozat rajzolódva maradt",
    }).toBe(false)
    const bodyRect = await rectOf("body")
    await expect.poll(async () => {
      const dashed = (await drawnBoxes()).filter((box) => box.dashed)
      const first = dashed[0]
      return dashed.length === 1 && first !== undefined && closeEdges(first, bodyRect)
    }, {
      message: "a kereten kívüli elengedés után nem a lebegő körvonal maradt",
    }).toBe(true)

    const back = await centerOf("#fejlec")
    await page.mouse.move(Math.round(origin.x + back.x), Math.round(origin.y + back.y))
    const backRect = await rectOf("#fejlec")
    await expect.poll(async () => {
      const dashed = (await drawnBoxes()).filter((box) => box.dashed)
      const first = dashed[0]
      return dashed.length === 1 && first !== undefined && closeEdges(first, backRect)
    }, {
      message: "gomb nélküli visszatérés után rajzolt piszkozat maradt",
    }).toBe(true)

    await page.locator("#kijeloles").click()
    await expect.poll(async () => (await drawnBoxes()).filter((box) => box.dashed).length, {
      message: "a kijelölés kikapcsolása után körvonal maradt",
    }).toBe(0)
    await expectSolidBoxOn("#sor-20")
    await expectSolidBoxOn("#fejlec")
    await expectSolidBoxOn("#ragados")
    await expectSolidBoxOn("#kilogo", "#vago")
  } finally {
    await service.stop()
  }
})
