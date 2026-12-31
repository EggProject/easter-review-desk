import { isViewerLine } from "./guards.ts"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { evidence, options } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startService, type StartedService } from "@easter-review-desk/browser-harness/browser-harness"

const evidenceFolder = fileURLToPath(evidence)

// Chromium 159 halves the viewport of an out-of-process iframe under an emulated
// deviceScaleFactor of 2 (crbug.com/590505184, microsoft/playwright#44446).
// SHORTCUT: deviceScaleFactor 1; return to the config default once Chromium fixes it.
test.use({ deviceScaleFactor: options.deviceScaleFactor })

let service: StartedService | undefined
let baseUrl: string
let htmlOrigin: string
let reviewIds: Readonly<Record<string, string>>

function idFor(specId: string): string {
  const resolved = reviewIds[specId]
  if (!resolved) {
    throw new Error(`Missing uploaded reviewId for spec ${specId}`)
  }
  return resolved
}

function expectedEntryUrl(reviewId: string, entryPath: string): string {
  return new URL(`/html/${encodeURIComponent(reviewId)}/1/${entryPath}`, htmlOrigin).href
}

test.beforeAll(async () => {
  service = await startService("packages/test-kit/browser/html-viewer/serve.ts")
  if (!isViewerLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  htmlOrigin = service.line.htmlOrigin
  reviewIds = service.line.reviewIds
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openHtmlReview(
  page: Page,
  reviewId: string,
  mode: { panel?: "tabs" | "standin"; entry?: "media" | "desk" | "wrong-route" | "other-pane" } = {}
): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: options.colorScheme })
  const params = new URLSearchParams({ review: reviewId })
  if (mode.panel === "tabs") params.set("panel", "tabs")
  if (mode.entry) params.set("entry", mode.entry)
  await page.goto(`${baseUrl}/?${params.toString()}`)
  await page.waitForSelector(
    `[data-testid="fixture-screen"][data-review-id="${reviewId}"]`
  )
  await page.waitForSelector('[data-testid="html-viewer"]')
}

async function waitForFrameReady(
  page: Page,
  title: string
): Promise<{ iframe: Locator; frame: FrameLocator }> {
  const iframe = page.locator(`iframe[title="${title}"]`)
  await expect(iframe, `iframe "${title}" visible`).toBeVisible()
  await expect(iframe, `iframe "${title}" sandboxed`).toHaveAttribute(
    "sandbox",
    "allow-scripts allow-same-site-none-cookies"
  )
  const frame = page.frameLocator(`iframe[title="${title}"]`)
  const body = frame.locator("body")
  await expect(body, `iframe "${title}" body ready`).toBeVisible()
  expect(await rendered(body, () => body.evaluate((element) => element.ownerDocument.readyState), matches("complete")), `iframe "${title}" document loaded`).toBe("complete")
  return { iframe, frame }
}

async function expectDistinctPair(
  pairId: string,
  oldIframe: Locator,
  oldFrame: FrameLocator,
  newIframe: Locator,
  newFrame: FrameLocator
) {
  await expect(oldIframe).toHaveAttribute(
    "src",
    expectedEntryUrl(pairId, "old/index.html")
  )
  await expect(newIframe).toHaveAttribute(
    "src",
    expectedEntryUrl(pairId, "new/index.html")
  )
  await expect(oldFrame.getByRole("heading", { level: 1 })).toHaveText(
    "Kosár (régi nézet)"
  )
  await expect(newFrame.getByRole("heading", { level: 1 })).toHaveText(
    "Kosár (új nézet)"
  )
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

async function requireBox(locator: Locator, label: string) {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`missing bounding box for ${label}`)
  return box
}

function rightSplitPanels(page: Page) {
  const handle = page.getByRole("separator", {
    name: "A döntési panel és a jelölések listájának méretezése",
  })
  const verticalGroup = handle.locator("..")
  const panels = verticalGroup.locator(':scope > [data-slot="resizable-panel"]')
  return {
    handle,
    panels,
    upperPanel: panels.nth(0),
    lowerPanel: panels.nth(1),
  }
}

test("shows HTML-terv and HTML prototípus badges, prototype order, and interactive state inside sandboxed frames", async ({
  page,
}) => {
  await page.setViewportSize(options.viewport)

  const ordersId = idFor("r-orders-mockup")
  await openHtmlReview(page, ordersId)
  const mockupBadge = page.locator('[data-html-pane="a"] [data-slot="badge"]')
  await expect(mockupBadge, "mockup badge").toBeVisible()
  await expect(mockupBadge, "mockup badge").toHaveText("HTML-terv")
  const { iframe: mockupIframe, frame: mockupFrame } = await waitForFrameReady(
    page,
    "Rendelések"
  )
  const expectedOrdersUrl = expectedEntryUrl(ordersId, "index.html")
  await expect(mockupIframe).toHaveAttribute("src", expectedOrdersUrl)
  expect(new URL(expectedOrdersUrl).origin).not.toBe(new URL(baseUrl).origin)

  await mockupFrame.locator('[data-order-id="1042"]').click()
  await expect(
    mockupFrame.locator("#order-details"),
    "clicked order details visible in mockup frame"
  ).toBeVisible()
  await expect(mockupFrame.locator("[data-detail-title]")).toHaveText(
    "Rendelés #1042 részletei"
  )

  const cartId = idFor("r-cart-html")
  await openHtmlReview(page, cartId, { panel: "tabs" })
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
  const openTabButton = page.getByRole("button", {
    name: "Új kosár oldal megnyitása új fülön",
  })
  await expect(openTabButton).toContainText("Új fülön")

  const { iframe: cartIframe, frame: cartFrame } = await waitForFrameReady(
    page,
    "Új kosár oldal"
  )
  await expect(cartIframe).toHaveAttribute(
    "src",
    expectedEntryUrl(cartId, "%20index.html")
  )

  const widthBox = await requireBox(widthGroup, "width group")
  const badgeBox = await requireBox(protoBadge, "prototype badge")
  const openTabBox = await requireBox(openTabButton, "open in tab button")
  const cartIframeBox = await requireBox(cartIframe, "cart iframe")
  expect(
    widthBox.y + widthBox.height,
    "width controls appear above pane badge"
  ).toBeLessThanOrEqual(badgeBox.y)
  expect(
    badgeBox.x + badgeBox.width,
    "pane badge appears before open-in-tab button"
  ).toBeLessThanOrEqual(openTabBox.x)
  expect(
    Math.max(badgeBox.y + badgeBox.height, openTabBox.y + openTabBox.height),
    "pane badge and open-in-tab button appear above frame"
  ).toBeLessThanOrEqual(cartIframeBox.y)

  const { handle, panels, upperPanel, lowerPanel } = rightSplitPanels(page)
  await expect(handle).toBeVisible()
  await expect(panels).toHaveCount(2)
  const tabs = upperPanel.getByRole("tablist").getByRole("tab")
  await expect(tabs).toHaveCount(4)
  expect(await tabs.allTextContents()).toEqual([
    "Döntés",
    "Megjegyzések (0)",
    "Körök (1)",
    "Adatok",
  ])
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true")
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "false")
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "false")
  await expect(tabs.nth(3)).toHaveAttribute("aria-selected", "false")
  const lowerBlock = lowerPanel.getByTestId("lower-test-block")
  await expect(lowerBlock).toBeVisible()
  await expect(lowerBlock).toHaveText(
    "Alsó panel próbatartalma"
  )
  const upperPanelBox = await requireBox(upperPanel, "upper right panel")
  const lowerPanelBox = await requireBox(lowerPanel, "lower right panel")
  expect(
    upperPanelBox.y + upperPanelBox.height,
    "tabs panel stays above lower list panel"
  ).toBeLessThanOrEqual(lowerPanelBox.y)

  await cartFrame.locator('#row-mug [data-step="1"]').click()
  await expect(cartFrame.locator("#row-mug [data-quantity]")).toHaveText("2")
  await expect(cartFrame.locator("[data-total]")).toHaveText("15 970 Ft")
  console.log(
    `Badges verified ("HTML-terv", "HTML prototípus"); interactive clicks changed #1042 details and cart total to 15 970 Ft`
  )
})

async function scrollViewerHorizontally(pane: Locator, width: number) {
  // The pane receives wheel input on its top border. One pixel below it the iframe owns the input.
  const box = await requireBox(pane, "horizontal viewer viewport")
  const point = { x: Math.floor(box.x + box.width / 2), y: Math.ceil(box.y) }
  const mouse = pane.page().mouse
  await mouse.move(point.x, point.y)
  const { start, end } = await pane.evaluate((viewport, { x, y }) => {
    const target = document.elementFromPoint(x, y)
    if (!target || !viewport.contains(target) || target instanceof HTMLIFrameElement || !target.matches(":hover")) {
      throw new Error("The pointer missed the HTML viewer border")
    }
    return { start: viewport.scrollLeft, end: viewport.scrollWidth - viewport.clientWidth }
  }, point)
  expect(end, `horizontal overflow at ${String(width)} px`).toBeGreaterThan(start)

  const movement = await pane.evaluateHandle((viewport) => ({
    finished: new Promise<number>((resolve) => {
      viewport.addEventListener("scrollend", () => { resolve(viewport.scrollLeft) }, { once: true })
    }),
  }))
  try {
    await mouse.wheel(end - start, 0)
    const position = await movement.evaluate(({ finished }) => finished)
    expect(position, `Chrome horizontal scroll at ${String(width)} px`).toBe(end)
    console.log(`Viewer horizontal scrollLeft at ${String(width)} px: ${String(position)}`)
  } finally {
    await movement.dispose()
  }
}

test("keeps Rendelések order details open while switching from Illesztés to 390, 768 and 1280 px", async ({
  page,
}) => {
  await page.setViewportSize(options.viewport)
  await openHtmlReview(page, idFor("r-orders-mockup"), { panel: "tabs" })
  // This fixture has no extension. Its bridge alert inserts a row above the pane and moves the wheel target.
  await expect(page.getByTestId("html-viewer").getByText("A jelöléshez bővítmény kell", { exact: true })).toBeVisible()
  const { iframe, frame } = await waitForFrameReady(page, "Rendelések")
  const paneViewport = page.locator(
    '[data-html-pane="a"] [data-slot="scroll-area-viewport"]'
  )

  await expect(frame.locator("[data-viewport-width]")).toHaveText(/^\d+ px$/)
  const order = frame.locator('[data-order-id="1042"]')
  await order.hover()
  expect(await order.evaluate((element) => element.matches(":hover")), "Chrome routes the pointer to the order button").toBe(true)
  await order.click()
  const details = frame.locator("#order-details")
  await expect(details).toBeVisible()
  await expect(details).toBeInViewport()
  await expect(frame.locator("[data-detail-title]")).toHaveText(
    "Rendelés #1042 részletei"
  )
  await expect(frame.locator("[data-detail-address]")).toContainText(
    "6720 Szeged, Fő utca 12."
  )

  const fitMeasured = await measureFrame(iframe, frame)
  const availableWidth = await paneViewport.evaluate((el) => el.clientWidth)
  expect(
    Math.abs(fitMeasured.cssWidth - (availableWidth - 2)),
    `Illesztés width ${String(fitMeasured.cssWidth)} fills pane available width ${String(availableWidth - 2)}`
  ).toBeLessThanOrEqual(options.fitTolerancePx)
  expect(
    Math.abs(fitMeasured.innerWidth - fitMeasured.cssWidth),
    `Illesztés document width ${String(fitMeasured.innerWidth)} matches frame width ${String(fitMeasured.cssWidth)}`
  ).toBeLessThanOrEqual(options.documentTolerancePx)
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
    expect(await rendered(page, async () => (await measureFrame(iframe, frame)).cssWidth, matches(width)), `frame css width should become ${String(width)} px`)
      .toBe(width)
    const afterMetrics = await measureFrame(iframe, frame)
    expect(afterMetrics.computedWidth, `computed width at ${String(width)} px`).toBe(
      `${String(width)}px`
    )
    expect(afterMetrics.innerWidth, `document width at ${String(width)} px`).toBe(width)
    await expect(
      details,
      `order details stay visible at ${String(width)} px`
    ).toBeVisible()
    await expect(frame.locator("[data-detail-title]")).toHaveText(
      "Rendelés #1042 részletei"
    )
    await details.evaluate((el) => {
      el.ownerDocument.defaultView?.scrollBy(0, el.getBoundingClientRect().top)
    })
    if (width > availableWidth) {
      await scrollViewerHorizontally(paneViewport, width)
    }
    await expect(
      details,
      `order details intersect viewport at ${String(width)} px`
    ).toBeInViewport()
    measuredWidths.push({ label: `${String(width)} px`, ...afterMetrics })
  }

  console.log(`Rendelések measured frame widths: ${JSON.stringify(measuredWidths)}`)
})

test("opens the same HTML bundle resource in a separate tab at the HTML serving address while Desk stays on the item", async ({
  page,
}) => {
  await page.setViewportSize(options.viewport)
  const ordersId = idFor("r-orders-mockup")
  await openHtmlReview(page, ordersId)
  const { iframe } = await waitForFrameReady(page, "Rendelések")
  const frameSrc = expectedEntryUrl(ordersId, "index.html")
  await expect(iframe).toHaveAttribute("src", frameSrc)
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
    "sandbox allow-scripts allow-same-site-none-cookies"
  )
  await expect(tab.getByRole("heading", { name: "Rendelések" })).toBeVisible()
  await tab.locator('[data-order-id="1041"]').click()
  await expect(tab.locator("[data-detail-title]")).toHaveText(
    "Rendelés #1041 részletei"
  )

  await expect(page.getByTestId("fixture-screen")).toHaveAttribute(
    "data-review-id",
    ordersId
  )
  await expect(iframe).toHaveAttribute("src", frameSrc)
  console.log(`New tab URL: ${tab.url()} (Desk stayed on ${ordersId} at ${page.url()})`)
  await tab.close()
})

test("controls both old and new live HTML panes with one width selector and preserves order across side-by-side and stacked layouts", async ({
  page,
}) => {
  await page.setViewportSize(options.viewport)
  const pairId = idFor("r-cart-old-new-html")
  await openHtmlReview(page, pairId, { panel: "tabs" })

  const widthGroups = page.getByRole("group", { name: "Nézet szélessége" })
  await expect(widthGroups, "single width selector for two panes").toHaveCount(1)

  const layoutGroup = page.getByRole("group", { name: "A két oldal elrendezése" })
  const layoutButtons = layoutGroup.getByRole("button")
  await expect(layoutButtons).toHaveText(["Egymás mellett", "Egymás alatt"])
  const sideToggle = layoutButtons.nth(0)
  const stackToggle = layoutButtons.nth(1)
  await expect(sideToggle).toBeVisible()
  await expect(stackToggle).toBeVisible()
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
  await expectDistinctPair(pairId, oldIframe, oldFrame, newIframe, newFrame)

  const sideBox = await requireBox(sideToggle, "side-by-side layout button")
  const stackBox = await requireBox(stackToggle, "stacked layout button")
  expect(sideBox.x + sideBox.width, "side-by-side button comes first").toBeLessThanOrEqual(stackBox.x)
  const widthBox = await requireBox(widthGroups, "width group")
  const layoutBox = await requireBox(layoutGroup, "layout group")
  const widthBottom = widthBox.y + widthBox.height
  const sameRow = layoutBox.y < widthBottom && widthBox.y < layoutBox.y + layoutBox.height
  if (sameRow) {
    expect(widthBox.x + widthBox.width, "width selector is left of layout toggle").toBeLessThanOrEqual(layoutBox.x)
  } else {
    expect(widthBottom, "width selector is above layout toggle").toBeLessThanOrEqual(layoutBox.y)
  }
  for (const [paneSelector, iframe] of [
    ['[data-html-pane="a"]', oldIframe],
    ['[data-html-pane="b"]', newIframe],
  ] as const) {
    const paneBadge = page.locator(`${paneSelector} [data-slot="badge"]`)
    const paneOpenTab = page.locator(paneSelector).getByRole("button", {
      name: /megnyitása új fülön/,
    })
    const badgeBox = await requireBox(paneBadge, `${paneSelector} badge`)
    const openTabBox = await requireBox(paneOpenTab, `${paneSelector} open tab`)
    const iframeBox = await requireBox(iframe, `${paneSelector} iframe`)
    expect(widthBox.y + widthBox.height).toBeLessThanOrEqual(badgeBox.y)
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(openTabBox.x)
    expect(
      Math.max(badgeBox.y + badgeBox.height, openTabBox.y + openTabBox.height)
    ).toBeLessThanOrEqual(iframeBox.y)
  }

  await oldFrame.locator("[data-toggle-details]").click()
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(oldFrame.locator("[data-details]")).toContainText(
    "Régi szállítási összegző"
  )
  await newFrame.locator('#row-apron [data-step="1"]').click()
  await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")

  await page.screenshot({ path: join(evidenceFolder, "html-two-panes.png") })

  const paneA = page.locator('[data-html-pane="a"]')
  const paneB = page.locator('[data-html-pane="b"]')
  const sideBoxA = await requireBox(paneA, "pane a side-by-side")
  const sideBoxB = await requireBox(paneB, "pane b side-by-side")
  expect(
    sideBoxA.x + sideBoxA.width,
    "Egymás mellett keeps pane a left of pane b"
  ).toBeLessThanOrEqual(sideBoxB.x)

  const twoPaneWidths: Array<{ width: number; a: number; b: number }> = []
  for (const width of [390, 768, 1280] as const) {
    await page.getByRole("button", { name: `${String(width)} px` }).click()
    expect(await rendered(page, async () => (await measureFrame(oldIframe, oldFrame)).cssWidth, matches(width)))
      .toBe(width)
    expect(await rendered(page, async () => (await measureFrame(newIframe, newFrame)).cssWidth, matches(width)))
      .toBe(width)
    const a = await measureFrame(oldIframe, oldFrame)
    const b = await measureFrame(newIframe, newFrame)
    twoPaneWidths.push({ width, a: a.cssWidth, b: b.cssWidth })
    await expect(oldFrame.locator("[data-details]")).toBeVisible()
    await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")
  }

  await stackToggle.click()
  await expect(stackToggle).toHaveAttribute("aria-pressed", "true")
  await expect(sideToggle).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByTestId("html-panes")).toHaveAttribute(
    "data-layout",
    "stack"
  )
  const stackBoxA = await requireBox(paneA, "pane a stacked")
  const stackBoxB = await requireBox(paneB, "pane b stacked")
  expect(
    stackBoxA.y + stackBoxA.height,
    "Egymás alatt keeps pane a above pane b"
  ).toBeLessThanOrEqual(stackBoxB.y)

  const stackedA = await measureFrame(oldIframe, oldFrame)
  const stackedB = await measureFrame(newIframe, newFrame)
  expect(stackedA.cssWidth).toBe(1280)
  expect(stackedB.cssWidth).toBe(1280)
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")

  await sideToggle.click()
  await expect(sideToggle).toHaveAttribute("aria-pressed", "true")
  await expect(stackToggle).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByTestId("html-panes")).toHaveAttribute(
    "data-layout",
    "side"
  )
  const restoredBoxA = await requireBox(paneA, "pane a restored side-by-side")
  const restoredBoxB = await requireBox(paneB, "pane b restored side-by-side")
  expect(
    restoredBoxA.x + restoredBoxA.width,
    "Returning to Egymás mellett keeps pane a left of pane b"
  ).toBeLessThanOrEqual(restoredBoxB.x)
  const restoredA = await measureFrame(oldIframe, oldFrame)
  const restoredB = await measureFrame(newIframe, newFrame)
  expect(restoredA.cssWidth).toBe(1280)
  expect(restoredB.cssWidth).toBe(1280)
  await expect(oldFrame.getByRole("heading", { level: 1 })).toHaveText(
    "Kosár (régi nézet)"
  )
  await expect(newFrame.getByRole("heading", { level: 1 })).toHaveText(
    "Kosár (új nézet)"
  )
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("#row-apron [data-quantity]")).toHaveText("2")
  console.log(`Two-pane shared widths: ${JSON.stringify(twoPaneWidths)}`)
})

test("splits right panel 55/45 at the desktop viewport with independent scrolling, reachable upper block, and draggable handle", async ({
  page,
}) => {
  await page.setViewportSize(options.viewport)
  const pairId = idFor("r-cart-old-new-html")
  await openHtmlReview(page, pairId)
  const { iframe: oldIframe, frame: oldFrame } = await waitForFrameReady(page, "Régi állapot")
  const { iframe: newIframe, frame: newFrame } = await waitForFrameReady(page, "Új állapot")
  await expectDistinctPair(pairId, oldIframe, oldFrame, newIframe, newFrame)

  const { handle, panels, upperPanel, lowerPanel } = rightSplitPanels(page)
  await expect(handle).toBeVisible()
  await expect(panels).toHaveCount(2)

  const upperBlock = upperPanel.getByTestId("upper-test-block")
  const lowerBlock = lowerPanel.getByTestId("lower-test-block")
  await expect(upperBlock).toHaveText("Felső panel próbatartalma")
  await expect(lowerBlock).toHaveText("Alsó panel próbatartalma")

  const upperBox = await requireBox(upperPanel, "upper panel")
  const lowerBox = await requireBox(lowerPanel, "lower panel")
  const totalHeight = upperBox.height + lowerBox.height
  const initialUpperRatio = upperBox.height / totalHeight
  const initialLowerRatio = lowerBox.height / totalHeight
  expect(
    Math.abs(upperBox.height - totalHeight * 0.55),
    `upper height ${upperBox.height.toFixed(2)} within ${String(options.panelTolerancePx)}px of 55% of ${totalHeight.toFixed(2)}`
  ).toBeLessThanOrEqual(options.panelTolerancePx)
  expect(
    Math.abs(lowerBox.height - totalHeight * 0.45),
    `lower height ${lowerBox.height.toFixed(2)} within ${String(options.panelTolerancePx)}px of 45% of ${totalHeight.toFixed(2)}`
  ).toBeLessThanOrEqual(options.panelTolerancePx)

  await page.screenshot({ path: join(evidenceFolder, "html-panel.png") })

  const upperViewport = upperPanel.locator('[data-slot="scroll-area-viewport"]')
  const lowerViewport = lowerPanel.locator('[data-slot="scroll-area-viewport"]')

  const upperScrollBefore = await upperViewport.evaluate((el) => el.scrollTop)
  const lowerScrollBefore = await lowerViewport.evaluate((el) => el.scrollTop)
  expect(upperScrollBefore).toBe(0)
  expect(lowerScrollBefore).toBe(0)
  await expect(upperBlock).not.toBeInViewport()

  const upperOverflow = await upperViewport.evaluate(
    (el) => el.scrollHeight - el.clientHeight
  )
  expect(upperOverflow, "upper panel overflows vertically").toBeGreaterThan(options.minOverflowPx)
  const upperRect = await requireBox(upperViewport, "upper viewport")
  await page.mouse.move(
    upperRect.x + upperRect.width / 2,
    upperRect.y + upperRect.height / 2
  )
  await page.mouse.wheel(0, upperOverflow + 160)
  expect(await rendered(upperViewport, async () => await upperViewport.evaluate((el) => el.scrollTop), value => value >= upperOverflow - options.scrollTolerancePx), "upper panel scrollTop should increase from mouse wheel")
    .toBeGreaterThanOrEqual(upperOverflow - options.scrollTolerancePx)
  const upperScrollAfterUpper = await upperViewport.evaluate((el) => el.scrollTop)
  const lowerScrollAfterUpper = await lowerViewport.evaluate((el) => el.scrollTop)
  expect(lowerScrollAfterUpper, "lower scrollTop unchanged").toBe(0)
  await expect(upperBlock).toBeInViewport()

  const lowerOverflow = await lowerViewport.evaluate(
    (el) => el.scrollHeight - el.clientHeight
  )
  expect(lowerOverflow, "lower panel overflows vertically").toBeGreaterThan(options.minOverflowPx)
  const lowerRect = await requireBox(lowerViewport, "lower viewport")
  await page.mouse.move(
    lowerRect.x + lowerRect.width / 2,
    lowerRect.y + lowerRect.height / 2
  )
  await page.mouse.wheel(0, 140)
  expect(await rendered(lowerViewport, async () => await lowerViewport.evaluate((el) => el.scrollTop), value => value > 0), "lower panel scrollTop should increase from mouse wheel")
    .toBeGreaterThan(0)
  const upperScrollAfterLower = await upperViewport.evaluate((el) => el.scrollTop)
  const lowerScrollAfterLower = await lowerViewport.evaluate((el) => el.scrollTop)
  expect(upperScrollAfterLower, "upper scrollTop unchanged").toBe(
    upperScrollAfterUpper
  )

  const handleBox = await requireBox(handle, "vertical resize handle")
  const cx = handleBox.x + handleBox.width / 2
  const cy = handleBox.y + handleBox.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy - options.dragPx, { steps: options.dragSteps })
  await page.mouse.up()

  const draggedUpperBox = await requireBox(upperPanel, "dragged upper panel")
  const draggedLowerBox = await requireBox(lowerPanel, "dragged lower panel")
  const draggedUpperRatio =
    draggedUpperBox.height / (draggedUpperBox.height + draggedLowerBox.height)
  expect(
    initialUpperRatio - draggedUpperRatio,
    `dragged upper ratio ${draggedUpperRatio.toFixed(3)} changed from ${initialUpperRatio.toFixed(3)}`
  ).toBeGreaterThan(options.minRatioChange)

  console.log(
    `Panel split initial=${(initialUpperRatio * 100).toFixed(1)}%/${(initialLowerRatio * 100).toFixed(1)}%, dragged=${(draggedUpperRatio * 100).toFixed(1)}%/${((1 - draggedUpperRatio) * 100).toFixed(1)}%, scrollTops upper=${String(upperScrollAfterUpper)} lower=${String(lowerScrollAfterLower)}`
  )
})

test("stacks both live panes in order at 899 px with equal width, preserved details, and list below the frames", async ({
  page,
}) => {
  await page.setViewportSize(options.viewport)
  const pairId = idFor("r-cart-old-new-html")
  await openHtmlReview(page, pairId)
  const { iframe: oldIframe, frame: oldFrame } = await waitForFrameReady(
    page,
    "Régi állapot"
  )
  const { iframe: newIframe, frame: newFrame } = await waitForFrameReady(
    page,
    "Új állapot"
  )
  await expectDistinctPair(pairId, oldIframe, oldFrame, newIframe, newFrame)

  await oldFrame.locator("[data-toggle-details]").click()
  await newFrame.locator("[data-toggle-details]").click()
  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(oldFrame.locator("[data-details]")).toContainText(
    "Régi szállítási összegző"
  )
  await expect(newFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("[data-details]")).toContainText(
    "Új szállítási összegző"
  )

  await page.getByRole("button", { name: "390 px" }).click()
  expect(await rendered(page, async () => (await measureFrame(oldIframe, oldFrame)).cssWidth, matches(390)))
    .toBe(390)
  expect(await rendered(page, async () => (await measureFrame(newIframe, newFrame)).cssWidth, matches(390)))
    .toBe(390)

  await page.setViewportSize({ width: 899, height: options.viewport.height })
  await expect(page.getByTestId("html-panes")).toHaveAttribute(
    "data-layout",
    "stack"
  )
  await expect(
    page.getByRole("button", { name: "Egymás alatt" })
  ).toHaveCount(0)

  await expectDistinctPair(pairId, oldIframe, oldFrame, newIframe, newFrame)

  const boxA = await requireBox(oldIframe, "stacked old iframe")
  const boxB = await requireBox(newIframe, "stacked new iframe")
  const lowerSlot = page.getByTestId("html-lower-slot")
  await expect(lowerSlot).toBeVisible()
  await expect(lowerSlot.getByTestId("lower-test-block")).toHaveText(
    "Alsó panel próbatartalma"
  )
  const lowerBox = await requireBox(lowerSlot, "stacked lower slot")

  expect(Math.round(boxA.width), "pane a keeps 390 px at 899 px").toBe(390)
  expect(Math.round(boxB.width), "pane b keeps 390 px at 899 px").toBe(390)
  expect(
    boxA.y + boxA.height,
    "upper frame bottom does not extend over second frame"
  ).toBeLessThanOrEqual(boxB.y)
  expect(
    lowerBox.y,
    "lower list stands below second frame at 899 px"
  ).toBeGreaterThanOrEqual(boxB.y + boxB.height)

  await expect(oldFrame.locator("[data-details]")).toBeVisible()
  await expect(newFrame.locator("[data-details]")).toBeVisible()

  const outerViewport = page.getByTestId("fixture-screen").locator("..")
  await oldFrame.locator("html").evaluate((el) => {
    el.ownerDocument.defaultView?.scrollTo(0, el.scrollHeight)
  })
  await newFrame.locator("html").evaluate((el) => {
    el.ownerDocument.defaultView?.scrollTo(0, 0)
  })
  const seamY = (boxA.y + boxA.height + boxB.y) / 2
  await outerViewport.evaluate((el, targetTop) => {
    el.scrollTop = targetTop
  }, Math.max(0, Math.round(seamY - 450)))

  await expect(
    oldFrame.locator("[data-details]"),
    "old details in stacked viewport"
  ).toBeInViewport()
  await expect(
    page.locator('[data-html-pane="b"]').getByRole("heading", { name: "Új állapot" }),
    "new pane heading in stacked viewport"
  ).toBeInViewport()
  await expect(
    newFrame.getByRole("heading", { level: 1 }),
    "new heading in stacked viewport"
  ).toBeInViewport()
  await expect(
    newFrame.locator("#row-mug"),
    "new cart row in stacked viewport"
  ).toBeInViewport()

  await page.screenshot({ path: join(evidenceFolder, "html-stacked.png") })
  console.log(
    `899 px stacked: frameA.bottom=${String(Math.round(boxA.y + boxA.height))} <= frameB.top=${String(Math.round(boxB.y))}, frameB.bottom=${String(Math.round(boxB.y + boxB.height))} <= list.top=${String(Math.round(lowerBox.y))}, widths=${String(Math.round(boxA.width))}/${String(Math.round(boxB.width))}`
  )
})

test("enforces 900 px breakpoint boundary and rejects invalid HTML entry URLs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: options.viewport.height })
  await openHtmlReview(page, idFor("r-cart-old-new-html"))
  await waitForFrameReady(page, "Régi állapot")
  await waitForFrameReady(page, "Új állapot")

  await expect(page.getByRole("button", { name: "Egymás mellett" })).toBeVisible()
  await expect(page.getByTestId("html-panes")).toHaveAttribute("data-layout", "side")
  await expect(
    page.getByRole("separator", {
      name: "A döntési panel és a jelölések listájának méretezése",
    })
  ).toBeVisible()

  await page.setViewportSize({ width: 899, height: options.viewport.height })
  await expect(page.getByRole("button", { name: "Egymás mellett" })).toHaveCount(0)
  await expect(page.getByTestId("html-panes")).toHaveAttribute("data-layout", "stack")

  await page.setViewportSize(options.viewport)
  await openHtmlReview(page, "r-invalid-html")
  await expect(
    page.getByText("A HTML csomag belépési oldala nem érhető el")
  ).toBeVisible()
  await expect(page.locator("iframe")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Hibás csomag megnyitása új fülön" })
  ).toBeDisabled()

  const ordersId = idFor("r-orders-mockup")
  for (const mode of ["media", "desk", "wrong-route"] as const) {
    await openHtmlReview(page, ordersId, { entry: mode })
    await expect(
      page.getByText("A HTML csomag belépési oldala nem érhető el"),
      `empty state shown when entry mode is ${mode}`
    ).toBeVisible()
    await expect(page.locator("iframe")).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: "Rendelések megnyitása új fülön" })
    ).toBeDisabled()
  }

  const pairId = idFor("r-cart-old-new-html")
  await openHtmlReview(page, pairId, { entry: "other-pane" })
  const { iframe: newIframe } = await waitForFrameReady(page, "Új állapot")
  await expect(newIframe).toHaveAttribute("src", expectedEntryUrl(pairId, "new/index.html"))
  const oldPane = page.locator('[data-html-pane="a"]')
  await expect(oldPane.getByText("A HTML csomag belépési oldala nem érhető el")).toBeVisible()
  await expect(oldPane.locator("iframe")).toHaveCount(0)
  await expect(oldPane.getByRole("button", { name: "Régi állapot megnyitása új fülön" })).toBeDisabled()
})
