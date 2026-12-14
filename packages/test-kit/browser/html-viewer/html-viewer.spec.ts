import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type FrameLocator, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-55/", import.meta.url)
)

interface ServeLine {
  readonly url: string
  readonly htmlOrigin: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  return (
    "url" in value &&
    typeof value.url === "string" &&
    "htmlOrigin" in value &&
    typeof value.htmlOrigin === "string"
  )
}

let service: StartedService | undefined
let baseUrl: string
let htmlOrigin: string

test.beforeAll(async () => {
  service = await startService("packages/test-kit/browser/html-viewer/serve.ts")
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  htmlOrigin = service.line.htmlOrigin
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openHtmlReview(
  page: Page,
  reviewId: string,
  options: { panel?: "tabs" | "standin" } = {}
): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: "light" })
  const query =
    options.panel === "tabs"
      ? `review=${encodeURIComponent(reviewId)}&panel=tabs`
      : `review=${encodeURIComponent(reviewId)}`
  await page.goto(`${baseUrl}/?${query}`)
  await page.waitForSelector(
    `[data-testid="fixture-screen"][data-review-id="${reviewId}"]`,
    { timeout: 15000 }
  )
  await page.waitForSelector('[data-testid="html-viewer"]', { timeout: 15000 })
}

async function waitForFrameReady(
  page: Page,
  title: string
): Promise<{ iframe: Locator; frame: FrameLocator }> {
  const iframe = page.locator(`iframe[title="${title}"]`)
  await expect(iframe, `iframe "${title}" visible`).toBeVisible()
  await expect(iframe, `iframe "${title}" sandboxed`).toHaveAttribute(
    "sandbox",
    "allow-scripts"
  )
  const frame = page.frameLocator(`iframe[title="${title}"]`)
  await expect(frame.locator("body"), `iframe "${title}" body ready`).toBeVisible()
  return { iframe, frame }
}

async function measureFrame(iframe: Locator, frame: FrameLocator) {
  const box = await iframe.boundingBox()
  if (!box) throw new Error("missing iframe bounding box")
  const metrics = await frame.locator("html").evaluate((element) => ({
    clientWidth: element.clientWidth,
    innerWidth: element.ownerDocument.defaultView?.innerWidth ?? 0,
    dpr: element.ownerDocument.defaultView?.devicePixelRatio ?? 0,
  }))
  const computedWidth = await iframe.evaluate((el) => getComputedStyle(el).width)
  return {
    cssWidth: Math.round(box.width),
    computedWidth,
    clientWidth: metrics.clientWidth,
    innerWidth: metrics.innerWidth,
    dpr: metrics.dpr,
  }
}

test("shows HTML mockup and HTML prototípus badges and interactive state inside sandboxed frames", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })

  await openHtmlReview(page, "r-orders-mockup")
  const mockupBadge = page.locator('[data-html-pane="a"] [data-slot="badge"]')
  await expect(mockupBadge, "mockup badge").toHaveText("HTML mockup")
  const { iframe: mockupIframe, frame: mockupFrame } = await waitForFrameReady(
    page,
    "Rendelések"
  )
  const mockupSrc = await mockupIframe.getAttribute("src")
  expect(mockupSrc, "mockup iframe src at HTML origin").toBeTruthy()
  if (!mockupSrc) return
  expect(new URL(mockupSrc).origin).toBe(htmlOrigin)
  expect(new URL(mockupSrc).origin).not.toBe(new URL(baseUrl).origin)

  await mockupFrame.locator('[data-order-id="1042"]').click()
  await expect(
    mockupFrame.locator("#order-details"),
    "clicked order details visible in mockup frame"
  ).toBeVisible()
  await expect(mockupFrame.locator("[data-detail-title]")).toHaveText(
    "Rendelés #1042 részletei"
  )

  await openHtmlReview(page, "r-cart-html", { panel: "tabs" })
  const protoBadge = page.locator('[data-html-pane="a"] [data-slot="badge"]')
  await expect(protoBadge, "prototype badge").toHaveText("HTML prototípus")

  const widthGroup = page.getByRole("group", { name: "Nézet szélessége" })
  await expect(widthGroup).toBeVisible()
  const widthLabels = await widthGroup
    .locator('[data-slot="toggle-group-item"]')
    .allTextContents()
  expect(widthLabels).toEqual(["Illesztés", "390 px", "768 px", "1280 px"])
  await expect(
    widthGroup.getByRole("button", { name: "Illesztés" })
  ).toHaveAttribute("aria-pressed", "true")
  await expect(
    page.getByRole("button", { name: "Új kosár oldal megnyitása új fülön" })
  ).toContainText("Új fülön")

  await expect(page.getByRole("tab", { name: "Döntés" })).toBeVisible()
  await expect(page.getByRole("tab", { name: /Megjegyzések/ })).toBeVisible()
  await expect(page.getByTestId("lower-test-block")).toHaveText(
    "Alsó panel próbatartalma"
  )

  const { frame: cartFrame } = await waitForFrameReady(page, "Új kosár oldal")
  await cartFrame.locator('#row-mug [data-step="1"]').click()
  await expect(cartFrame.locator("#row-mug [data-quantity]")).toHaveText("2")
  await expect(cartFrame.locator("[data-total]")).toHaveText("15 970 Ft")
  console.log(
    `Badges verified ("HTML mockup", "HTML prototípus"); interactive clicks changed #1042 details and cart total to 15 970 Ft`
  )
})

test("keeps Rendelések order details open while switching from Illesztés to 390, 768 and 1280 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openHtmlReview(page, "r-orders-mockup", { panel: "tabs" })
  const { iframe, frame } = await waitForFrameReady(page, "Rendelések")

  await frame.locator('[data-order-id="1042"]').click()
  const details = frame.locator("#order-details")
  await expect(details).toBeVisible()
  await expect(frame.locator("[data-detail-title]")).toHaveText(
    "Rendelés #1042 részletei"
  )
  await expect(frame.locator("[data-detail-address]")).toContainText(
    "6720 Szeged, Fő utca 12."
  )

  const fitMeasured = await measureFrame(iframe, frame)
  expect(fitMeasured.cssWidth, "Illesztés fills container").toBeGreaterThan(500)
  await page.screenshot({ path: join(evidenceFolder, "html-single.png") })

  const measuredWidths: Array<{
    label: string
    cssWidth: number
    computedWidth: string
    clientWidth: number
    innerWidth: number
    dpr: number
  }> = [
    {
      label: "Illesztés",
      ...fitMeasured,
    },
  ]

  for (const width of [390, 768, 1280] as const) {
    const toggle = page.getByRole("button", { name: `${String(width)} px` })
    await toggle.click()
    await expect(toggle).toHaveAttribute("aria-pressed", "true")
    await expect
      .poll(async () => (await measureFrame(iframe, frame)).cssWidth, {
        message: `frame css width should become ${String(width)} px`,
      })
      .toBe(width)
    const afterMetrics = await measureFrame(iframe, frame)
    expect(afterMetrics.computedWidth, `computed width at ${String(width)} px`).toBe(
      `${String(width)}px`
    )
    await expect(
      details,
      `order details stay visible at ${String(width)} px`
    ).toBeVisible()
    await expect(frame.locator("[data-detail-title]")).toHaveText(
      "Rendelés #1042 részletei"
    )
    measuredWidths.push({ label: `${String(width)} px`, ...afterMetrics })
  }

  console.log(`Rendelések measured frame widths: ${JSON.stringify(measuredWidths)}`)
})

test("opens the same HTML bundle resource in a separate tab at the HTML serving address while Desk stays on the item", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openHtmlReview(page, "r-orders-mockup")
  const { iframe } = await waitForFrameReady(page, "Rendelések")
  const frameSrc = await iframe.getAttribute("src")
  expect(frameSrc).toBeTruthy()
  if (!frameSrc) return
  expect(new URL(frameSrc).origin).toBe(htmlOrigin)
  expect(new URL(frameSrc).origin).not.toBe(new URL(baseUrl).origin)

  const popupPromise = page.waitForEvent("popup")
  const responsePromise = page.context().waitForEvent("response", {
    predicate: (response) => response.url() === frameSrc,
  })
  await page
    .getByRole("button", { name: "Rendelések megnyitása új fülön" })
    .click()
  const tab = await popupPromise
  const response = await responsePromise

  const headers = await response.allHeaders()
  expect(response.status(), "new tab HTTP status").toBe(200)
  expect(tab.url(), "new tab opens same bundle resource").toBe(frameSrc)
  expect(headers["content-security-policy"], "new tab sandbox CSP").toBe(
    "sandbox allow-scripts"
  )
  await expect(tab.getByRole("heading", { name: "Rendelések" })).toBeVisible()
  await tab.locator('[data-order-id="1041"]').click()
  await expect(tab.locator("[data-detail-title]")).toHaveText(
    "Rendelés #1041 részletei"
  )

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute(
    "data-review-id",
    "r-orders-mockup"
  )
  await expect(iframe).toHaveAttribute("src", frameSrc)
  console.log(`New tab URL: ${tab.url()} (Desk stayed on r-orders-mockup at ${page.url()})`)
  await tab.close()
})

test("controls both old and new live HTML panes with one width selector and preserves order across side-by-side and stacked layouts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openHtmlReview(page, "r-cart-old-new-html", { panel: "tabs" })

  const widthGroups = page.getByRole("group", { name: "Nézet szélessége" })
  await expect(widthGroups, "single width selector for two panes").toHaveCount(1)

  const sideToggle = page.getByRole("button", { name: "Egymás mellett" })
  const stackToggle = page.getByRole("button", { name: "Egymás alatt" })
  await expect(sideToggle).toHaveAttribute("aria-pressed", "true")
  await expect(stackToggle).toHaveAttribute("aria-pressed", "false")

  const { iframe: oldIframe, frame: oldFrame } = await waitForFrameReady(
    page,
    "Régi állapot"
  )
  const { iframe: newIframe, frame: newFrame } = await waitForFrameReady(
    page,
    "Új állapot"
  )
  await oldFrame.locator("[data-toggle-details]").click()
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await newFrame.locator('#row-apron [data-step="1"]').click()
  await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")

  await page.screenshot({ path: join(evidenceFolder, "html-two-panes.png") })

  const paneA = page.locator('[data-html-pane="a"]')
  const paneB = page.locator('[data-html-pane="b"]')
  const sideBoxA = await paneA.boundingBox()
  const sideBoxB = await paneB.boundingBox()
  if (!sideBoxA || !sideBoxB) throw new Error("missing side-by-side pane boxes")
  expect(
    sideBoxA.x + sideBoxA.width,
    "Egymás mellett keeps pane a left of pane b"
  ).toBeLessThanOrEqual(sideBoxB.x + 1)

  const twoPaneWidths: Array<{ width: number; a: number; b: number }> = []
  for (const width of [390, 768, 1280] as const) {
    await page.getByRole("button", { name: `${String(width)} px` }).click()
    await expect
      .poll(async () => (await measureFrame(oldIframe, oldFrame)).cssWidth)
      .toBe(width)
    await expect
      .poll(async () => (await measureFrame(newIframe, newFrame)).cssWidth)
      .toBe(width)
    const a = await measureFrame(oldIframe, oldFrame)
    const b = await measureFrame(newIframe, newFrame)
    twoPaneWidths.push({ width, a: a.cssWidth, b: b.cssWidth })
    await expect(oldFrame.locator("[data-details]")).toBeVisible()
    await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")
  }

  await stackToggle.click()
  await expect(stackToggle).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByTestId("html-panes")).toHaveAttribute(
    "data-layout",
    "stack"
  )
  const stackBoxA = await paneA.boundingBox()
  const stackBoxB = await paneB.boundingBox()
  if (!stackBoxA || !stackBoxB) throw new Error("missing stacked pane boxes")
  expect(
    stackBoxA.y + stackBoxA.height,
    "Egymás alatt keeps pane a above pane b"
  ).toBeLessThanOrEqual(stackBoxB.y + 1)

  const stackedA = await measureFrame(oldIframe, oldFrame)
  const stackedB = await measureFrame(newIframe, newFrame)
  expect(stackedA.cssWidth).toBe(1280)
  expect(stackedB.cssWidth).toBe(1280)
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")
  console.log(`Two-pane shared widths: ${JSON.stringify(twoPaneWidths)}`)
})

test("splits right panel 55/45 at 1400x900 with independent scrolling, reachable upper block, and draggable handle", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openHtmlReview(page, "r-cart-old-new-html")
  await waitForFrameReady(page, "Régi állapot")
  await waitForFrameReady(page, "Új állapot")

  const upperBlock = page.getByTestId("upper-test-block")
  const lowerBlock = page.getByTestId("lower-test-block")
  await expect(upperBlock).toHaveText("Felső panel próbatartalma")
  await expect(lowerBlock).toHaveText("Alsó panel próbatartalma")

  const handle = page.getByRole("separator", {
    name: "A döntési panel és a jelölések listájának méretezése",
  })
  await expect(handle).toBeVisible()
  const verticalGroup = handle.locator("..")
  const panels = verticalGroup.locator(':scope > [data-slot="resizable-panel"]')
  await expect(panels).toHaveCount(2)
  const upperPanel = panels.nth(0)
  const lowerPanel = panels.nth(1)

  const upperBox = await upperPanel.boundingBox()
  const lowerBox = await lowerPanel.boundingBox()
  if (!upperBox || !lowerBox) throw new Error("missing right panel split boxes")
  const totalHeight = upperBox.height + lowerBox.height
  const initialUpperRatio = upperBox.height / totalHeight
  const initialLowerRatio = lowerBox.height / totalHeight
  expect(
    Math.abs(initialUpperRatio - 0.55),
    `initial upper ratio ${initialUpperRatio.toFixed(3)} near 0.55`
  ).toBeLessThan(0.03)
  expect(
    Math.abs(initialLowerRatio - 0.45),
    `initial lower ratio ${initialLowerRatio.toFixed(3)} near 0.45`
  ).toBeLessThan(0.03)

  await page.screenshot({ path: join(evidenceFolder, "html-panel.png") })

  const upperViewport = upperPanel.locator('[data-slot="scroll-area-viewport"]')
  const lowerViewport = lowerPanel.locator('[data-slot="scroll-area-viewport"]')

  const upperScrollBefore = await upperViewport.evaluate((el) => el.scrollTop)
  const lowerScrollBefore = await lowerViewport.evaluate((el) => el.scrollTop)
  expect(upperScrollBefore).toBe(0)
  expect(lowerScrollBefore).toBe(0)

  const upperOverflow = await upperViewport.evaluate(
    (el) => el.scrollHeight - el.clientHeight
  )
  expect(upperOverflow, "upper panel overflows vertically").toBeGreaterThan(20)
  await upperViewport.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const upperScrollAfterUpper = await upperViewport.evaluate((el) => el.scrollTop)
  const lowerScrollAfterUpper = await lowerViewport.evaluate((el) => el.scrollTop)
  expect(upperScrollAfterUpper, "upper scrollTop increased").toBeGreaterThan(0)
  expect(lowerScrollAfterUpper, "lower scrollTop unchanged").toBe(0)

  const upperRect = await upperViewport.boundingBox()
  const blockRect = await upperBlock.boundingBox()
  if (!upperRect || !blockRect) throw new Error("missing upper block bounding box")
  expect(
    blockRect.y + blockRect.height,
    "upper test block reachable inside upper panel viewport"
  ).toBeLessThanOrEqual(upperRect.y + upperRect.height + 2)
  expect(blockRect.y).toBeGreaterThanOrEqual(upperRect.y - 2)

  const lowerOverflow = await lowerViewport.evaluate(
    (el) => el.scrollHeight - el.clientHeight
  )
  expect(lowerOverflow, "lower panel overflows vertically").toBeGreaterThan(20)
  await lowerViewport.evaluate((el) => {
    el.scrollTop = 140
  })
  const upperScrollAfterLower = await upperViewport.evaluate((el) => el.scrollTop)
  const lowerScrollAfterLower = await lowerViewport.evaluate((el) => el.scrollTop)
  expect(lowerScrollAfterLower, "lower scrollTop increased").toBeGreaterThan(0)
  expect(upperScrollAfterLower, "upper scrollTop unchanged").toBe(
    upperScrollAfterUpper
  )

  const handleBox = await handle.boundingBox()
  if (!handleBox) throw new Error("missing vertical resize handle")
  const cx = handleBox.x + handleBox.width / 2
  const cy = handleBox.y + handleBox.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy - 110, { steps: 10 })
  await page.mouse.up()

  const draggedUpperBox = await upperPanel.boundingBox()
  const draggedLowerBox = await lowerPanel.boundingBox()
  if (!draggedUpperBox || !draggedLowerBox) {
    throw new Error("missing resized right panel boxes")
  }
  const draggedUpperRatio =
    draggedUpperBox.height / (draggedUpperBox.height + draggedLowerBox.height)
  expect(
    initialUpperRatio - draggedUpperRatio,
    `dragged upper ratio ${draggedUpperRatio.toFixed(3)} changed from ${initialUpperRatio.toFixed(3)}`
  ).toBeGreaterThan(0.05)

  console.log(
    `Panel split initial=${(initialUpperRatio * 100).toFixed(1)}%/${(initialLowerRatio * 100).toFixed(1)}%, dragged=${(draggedUpperRatio * 100).toFixed(1)}%/${((1 - draggedUpperRatio) * 100).toFixed(1)}%, scrollTops upper=${String(upperScrollAfterUpper)} lower=${String(lowerScrollAfterLower)}`
  )
})

test("stacks both live panes in order at 899 px with equal width, preserved details, and list below the frames", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openHtmlReview(page, "r-cart-old-new-html")
  const { iframe: oldIframe, frame: oldFrame } = await waitForFrameReady(
    page,
    "Régi állapot"
  )
  const { iframe: newIframe, frame: newFrame } = await waitForFrameReady(
    page,
    "Új állapot"
  )

  await oldFrame.locator("[data-toggle-details]").click()
  await newFrame.locator("[data-toggle-details]").click()
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("[data-details]")).toBeVisible()

  await page.getByRole("button", { name: "390 px" }).click()
  await expect
    .poll(async () => (await measureFrame(oldIframe, oldFrame)).cssWidth)
    .toBe(390)
  await expect
    .poll(async () => (await measureFrame(newIframe, newFrame)).cssWidth)
    .toBe(390)

  await page.setViewportSize({ width: 899, height: 900 })
  await expect(page.getByTestId("html-panes")).toHaveAttribute(
    "data-layout",
    "stack"
  )
  await expect(
    page.getByRole("button", { name: "Egymás alatt" })
  ).toHaveCount(0)

  const boxA = await oldIframe.boundingBox()
  const boxB = await newIframe.boundingBox()
  const lowerSlot = page.getByTestId("html-lower-slot")
  await expect(lowerSlot).toBeVisible()
  await expect(page.getByTestId("lower-test-block")).toHaveText(
    "Alsó panel próbatartalma"
  )
  const lowerBox = await lowerSlot.boundingBox()
  if (!boxA || !boxB || !lowerBox) {
    throw new Error("missing stacked frame or lower slot boxes at 899 px")
  }

  expect(Math.round(boxA.width), "pane a keeps 390 px at 899 px").toBe(390)
  expect(Math.round(boxB.width), "pane b keeps 390 px at 899 px").toBe(390)
  expect(
    boxA.y + boxA.height,
    "upper frame bottom does not extend over second frame"
  ).toBeLessThanOrEqual(boxB.y + 1)
  expect(
    lowerBox.y,
    "lower list stands below second frame at 899 px"
  ).toBeGreaterThanOrEqual(boxB.y + boxB.height - 1)

  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("[data-details]")).toBeVisible()

  await page.screenshot({ path: join(evidenceFolder, "html-stacked.png") })
  console.log(
    `899 px stacked: frameA.bottom=${String(Math.round(boxA.y + boxA.height))} <= frameB.top=${String(Math.round(boxB.y))}, frameB.bottom=${String(Math.round(boxB.y + boxB.height))} <= list.top=${String(Math.round(lowerBox.y))}, widths=${String(Math.round(boxA.width))}/${String(Math.round(boxB.width))}`
  )
})

test("enforces 900 px breakpoint boundary, rejects blob URLs, and returns 404 for unknown HTML resources", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 900 })
  await openHtmlReview(page, "r-cart-old-new-html")
  await waitForFrameReady(page, "Régi állapot")
  await waitForFrameReady(page, "Új állapot")

  await expect(page.getByRole("button", { name: "Egymás mellett" })).toBeVisible()
  await expect(page.getByTestId("html-panes")).toHaveAttribute("data-layout", "side")
  await expect(
    page.getByRole("separator", {
      name: "A döntési panel és a jelölések listájának méretezése",
    })
  ).toBeVisible()

  await page.setViewportSize({ width: 899, height: 900 })
  await expect(page.getByRole("button", { name: "Egymás mellett" })).toHaveCount(0)
  await expect(page.getByTestId("html-panes")).toHaveAttribute("data-layout", "stack")

  await page.setViewportSize({ width: 1400, height: 900 })
  await openHtmlReview(page, "r-invalid-html")
  await expect(
    page.getByText("A HTML csomag belépési oldala nem érhető el")
  ).toBeVisible()
  await expect(page.locator("iframe")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Hibás csomag megnyitása új fülön" })
  ).toBeDisabled()

  const missingResponse = await page.request.get(
    `${htmlOrigin}/html/r-orders-mockup/1/missing.html`
  )
  expect(missingResponse.status()).toBe(404)
  const traversalResponse = await page.request.get(
    `${htmlOrigin}/html/r-orders-mockup/1/%2e%2e/index.html`
  )
  expect(traversalResponse.status()).toBe(404)
})
