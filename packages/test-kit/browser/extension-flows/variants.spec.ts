import { checkLabels } from "../review-flows/shared/labels.ts"
import { sessionLabels } from "../../goldens/extension-flows/labels.ts"
import { createHash } from "node:crypto"
import { pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startDeskServer } from "../app-routes/server.ts"
import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows, scale, scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { expect, type Browser, type Locator, type Page } from "@playwright/test"
import { seedDesk } from "@easter-review-desk/test-fixtures/extension-flows/uploads"
import { revealedMark, variantsSample } from "@easter-review-desk/test-fixtures/extension-flows/variants"
import { variantPill, revealedViews, variantCards, variantWindows } from "../../goldens/extension-flows/prototype.ts"
import { footerButton, scene, typeLabels, widthItems } from "../../goldens/extension-flows/scenes.ts"
import { dialogWidths, variantsScene } from "../../goldens/extension-flows/variants.ts"
import { deskTest, seededTest } from "../review-flows/shared/service.ts"
import { checkFooter } from "./checking.ts"
import { newTabProblems } from "./frames.ts"

const test = deskTest()
// An emulated scale of 2 over a native scale of 1 halves every iframe document: the native scale is forced as well.
test.use({
  viewport: scene.viewport, colorScheme: scene.colorScheme,
  launchOptions: { args: [scaleArgument] },
})

const { key, filename, session } = variantsScene
const mockupLabel = "HTML-terv"
const expectedCards = variantCards.map(card => ({
  ...card,
  text: card.text.replace(`\n${typeLabels.mockup}\n`, `\n${mockupLabel}\n`),
  badges: card.badges.map(label => label === typeLabels.mockup ? mockupLabel : label),
}))
const badge = (page: Page, text: string) => page.locator('[data-slot="badge"]').filter({ hasText: new RegExp(`^${text}$`) })
const cards = (page: Page) => page.locator('[data-slot="card"]')
const dialog = (page: Page) => page.locator('[data-slot="dialog-content"]')

interface DocumentRead {
  readonly width: number
  readonly dpr: number
  readonly frameWidth: number
  readonly layout: string
  readonly title: string
}

// The document inside a frame, read once the frame has loaded, against the frame element's own width.
async function readDocument(frame: Locator): Promise<DocumentRead> {
  const handle = await frame.elementHandle()
  const content = await handle.contentFrame()
  if (!content) throw new Error("Missing HTML frame")
  await expect(content.locator("#summary")).toBeVisible()
  const document = await content.evaluate(() => ({
    width: innerWidth, dpr: devicePixelRatio, layout: window.document.body.className, title: window.document.title,
  }))
  const box = await handle.boundingBox()
  if (!box) throw new Error("Missing HTML frame box")
  return { ...document, frameWidth: box.width }
}

// A document narrower than its frame is the halved viewport of an emulated scale without the native one.
export function documentProblems(read: DocumentRead, expected: number | "fit") {
  return [
    ...(read.dpr === scale ? [] : [`document DPR ${String(read.dpr)}`]),
    ...(Math.abs(read.width - read.frameWidth) < flows.frameTolerance ? [] : [`document ${String(read.width)} in a ${String(read.frameWidth)} frame`]),
    ...(expected === "fit" || read.width === expected ? [] : [`document ${String(read.width)}, expected ${String(expected)}`]),
  ]
}

async function readCards(page: Page) {
  await expect(cards(page)).toHaveCount(variantsScene.layouts.length)
  const reads = []
  for (let index = 0; index < variantsScene.layouts.length; index++) {
    const card = cards(page).nth(index)
    const document = await readDocument(card.locator("iframe"))
    expect(documentProblems(document, "fit"), `card ${String(index)} frame`).toEqual([])
    reads.push({
      text: await card.innerText(),
      badges: await card.locator('[data-slot="badge"]').allInnerTexts(),
      controls: await card.getByRole("button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))),
      frameTitle: await card.locator("iframe").getAttribute("title"),
      document,
    })
  }
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  return reads
}

interface FrameView {
  readonly scrollX: number
  readonly scrollY: number
  readonly anchorInView: boolean
}

// Every card frame's scroll offsets after its next painted frame, and whether the anchor of the revealed mark intersects the visible frame.
async function readViews(page: Page, selector: string): Promise<FrameView[]> {
  const views = []
  for (let index = 0; index < variantsScene.layouts.length; index++) {
    const handle = await cards(page).nth(index).locator("iframe").elementHandle()
    const content = await handle.contentFrame()
    if (!content) throw new Error("Missing HTML frame")
    views.push(await content.evaluate(async (selector) => {
      await new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve) }) })
      const anchor = document.querySelector(selector)
      if (!anchor) throw new Error(`Missing anchor ${selector}`)
      const { left, top, right, bottom } = anchor.getBoundingClientRect()
      return { scrollX, scrollY, anchorInView: right > 0 && bottom > 0 && left < innerWidth && top < innerHeight }
    }, selector))
  }
  return views
}

async function openProduct(page: Page, deskUrl: string) {
  const { ids } = await seedDesk(deskUrl)
  await openReview(page, deskUrl, ids)
}

async function openReview(page: Page, deskUrl: string, ids: ReadonlyMap<string, string>) {
  await page.goto(deskUrl)
  await page.locator(`#inbox-row-${String(ids.get(key))}`).click()
  await page.keyboard.press("Enter")
}

test("constructed faults are rejected by the document width check", () => {
  const read = { width: 344, dpr: scale, frameWidth: 344 + flows.frameTolerance / 5, layout: "summary-right", title: "Kosár" } satisfies DocumentRead
  expect(documentProblems(read, "fit")).toEqual([])
  expect(documentProblems({ ...read, width: 172 }, "fit")).not.toEqual([])
  expect(documentProblems({ ...read, dpr: scale / 2 }, "fit")).not.toEqual([])
  expect(documentProblems({ ...read, width: 768, frameWidth: 768 }, 768)).toEqual([])
  expect(documentProblems({ ...read, width: 385, frameWidth: 770 }, 768)).not.toEqual([])
  expect(documentProblems(read, 390)).not.toEqual([])
})

test(`${filename}: ${key} reveals the first mark at DPR 2`, async ({ page, deskUrl }) => {
  const { review: sample } = await variantsSample(key)
  const mark = revealedMark(sample)
  await page.clock.setFixedTime(new Date(scene.clock))
  await openProduct(page, deskUrl)
  const result = await readCards(page)
  await checkFooter(page, footerButton)
  expect(await rendered(page, async () => (await readViews(page, mark.selector))[0]?.anchorInView, sameValue(true)), "the product reveals the first mark").toBe(true)
  const productViews = await readViews(page, mark.selector)
  console.log(filename, JSON.stringify({ result, productViews }))
  expect(productViews, "product frames against the revealed control").toEqual(revealedViews)

  // The input decides the output: every card shows its sample option, one recommendation on the first card.
  sample.options.forEach(({ label, description, recommended }, index) => {
    const card = result[index]
    expect(card?.text, label).toContain(label)
    expect(card?.text, label).toContain(description)
    expect(card?.badges.includes("Javasolt"), `${label} recommended`).toBe(recommended)
    expect(card?.badges.filter((text) => text === mockupLabel), `${label} type label`).toHaveLength(1)
    expect(card?.frameTitle).toBe(label)
    expect(card?.document.layout).toContain(variantsScene.layouts[index])
    expect(card?.controls).toEqual([`${label}: Ezt választom`, `${label} nagyítása`])
  })
  expect(sample.options.map(({ recommended }) => recommended).indexOf(true)).toBe(variantsScene.recommended)
  expect(sample.options.filter(({ recommended }) => recommended)).toHaveLength(1)
  expect(result.flatMap(({ badges }) => badges).filter((text) => text === "Javasolt")).toHaveLength(1)
  await checkLabels(badge(page, session), sessionLabels, filename)
  expect(result).toEqual(expectedCards)
})

type VariantsSample = Awaited<ReturnType<typeof variantsSample>>["review"]

async function enlarge(page: Page, index: number, label: string) {
  const card = cards(page).nth(index)
  await card.getByRole("button", { name: `${label} nagyítása`, exact: true }).click()
  const panel = dialog(page)
  await expect(panel).toHaveAttribute("data-open")
  await expect(panel.locator('[data-slot="dialog-title"]')).toHaveText(label)
  const frame = panel.locator("iframe")
  await expect(frame).toHaveAttribute("title", label)
  // The dialog zoom changes the frame box without resizing its document.
  await panel.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished))
  })
  return { panel, frame }
}

async function selectWidth(panel: Locator, frame: Locator, item: string) {
  const expected = item === "Illesztés" ? "fit" : dialogWidths.find((width) => item === `${String(width)} px`)
  if (expected === undefined) throw new Error(`Unknown width ${item}`)
  const group = panel.getByRole("group", { name: "Nézet szélessége", exact: true })
  const choice = group.getByRole("button", { name: item, exact: true })
  await choice.click()
  await expect(choice).toHaveAttribute("aria-pressed", "true")
  expect(await rendered(frame.contentFrame().locator("html"), async () => documentProblems(await readDocument(frame), expected), sameValue([]))).toEqual([])
  const read = await readDocument(frame)
  expect(documentProblems(read, expected)).toEqual([])
  return { item, read }
}

async function checkNewTab(panel: Locator, label: string, document: DocumentRead, text: string) {
  const trigger = panel.getByRole("button", { name: `${label} megnyitása új fülön`, exact: true })
  const [popup] = await Promise.all([panel.page().context().waitForEvent("page"), trigger.click()])
  try {
    const body = popup.locator("body")
    await expect(body).toHaveClass(document.layout)
    await expect(popup).toHaveTitle(document.title)
    await expect(body).toHaveText(text, { useInnerText: true })
    const tab = { title: await popup.title(), text: await body.innerText() }
    expect(newTabProblems(tab, document.title, text)).toEqual([])
    return tab
  } finally {
    await popup.close()
  }
}

async function inspectVariant(page: Page, sample: VariantsSample, index: number) {
  const option = sample.options[index]
  if (!option) throw new Error(`Missing option ${String(index)}`)
  const { label, id } = option
  const { panel, frame } = await enlarge(page, index, label)
  const switches = panel.getByRole("group", { name: "Változatok", exact: true }).getByRole("button")
  await expect(switches).toHaveText(sample.options.map((item) => item.label))
  const pressed = await switches.evaluateAll((buttons) => buttons.map((button) => [button.textContent, button.getAttribute("aria-pressed")]))
  expect(pressed).toEqual(sample.options.map((item) => [item.label, String(item.id === id)]))

  const controls = panel.getByRole("group", { name: "Nézet szélessége", exact: true }).locator('[data-slot="toggle-group-item"]')
  await expect(controls).toHaveText([...widthItems], { useInnerText: true })
  expect(await controls.allInnerTexts()).toEqual(widthItems)
  const widths = []
  for (const item of [widthItems[1], widthItems[0], ...widthItems.slice(2)]) {
    widths.push(await selectWidth(panel, frame, item))
    // The frame reports its width asynchronously. The mark's width notice changes the footer position.
    for (const mark of sample.markers.filter((marker) => marker.optionId === id)) {
      await expect(panel.getByText(mark.note, { exact: true })).toBeVisible()
      const notice = panel.getByText(`${String(mark.width)} px szélességen készült`, { exact: true })
      if (item === `${String(mark.width)} px`) await expect(notice).toHaveCount(0)
      else await expect(notice).toBeVisible()
    }
  }

  const text = await frame.contentFrame().locator("body").innerText()
  const document = await readDocument(frame)
  const tab = await checkNewTab(panel, label, document, text)
  const footer = panel.locator('[data-slot="dialog-footer"]')
  const close = footer.getByRole("button", { name: "Bezárás", exact: true })
  // The capture bridge alert inserts a row above the preview and moves the footer.
  await expect(panel.getByRole("alert").filter({ hasText: "A jelöléshez bővítmény kell" })).toBeVisible()
  await close.scrollIntoViewIfNeeded()
  await expect(close).toBeInViewport({ ratio: 1 })
  await close.click()
  await expect(dialog(page)).toHaveCount(0)
  return { label, pressed, widths, tab, layout: document.layout }
}

const dialogTest = seededTest(seedDesk, scene.clock)

dialogTest.describe(`${filename}: labels, enlargement, shared width, fit and new tab`, () => {
  dialogTest.beforeEach(async ({ page, deskUrl, seed }) => {
    await page.clock.setFixedTime(new Date(scene.clock))
    await openReview(page, deskUrl, seed.ids)
  })

  for (const [index, expected] of variantWindows.entries()) {
    dialogTest(expected.label, async ({ page }) => {
      const { review } = await variantsSample(key)
      const order = review.options.map(({ label }) => label)
      expect(order).toEqual(variantWindows.map(({ label }) => label))
      expect(variantsScene.layouts).toHaveLength(order.length)
      const expectedBadges = order.map(() => mockupLabel)
      const types = badge(page, `(?:${typeLabels.prototype}|${mockupLabel})`)
      await expect(types).toHaveText(expectedBadges, { useInnerText: true })
      expect(await types.allInnerTexts()).toEqual(expectedBadges)

      const result = await inspectVariant(page, review, index)
      console.log(filename, JSON.stringify({ result }))
      expect(result).toEqual(expected)
      expect(result.layout).toContain(variantsScene.layouts[index])
      const selected = result.pressed.filter(([, state]) => state === "true").map(([name]) => name)
      expect(selected).toEqual([order[index]])
    })
  }

  dialogTest("rejects a 400 px frame at 768 px", async ({ page }) => {
    const { panel, frame } = await enlarge(page, 0, variantWindows[0].label)
    await selectWidth(panel, frame, "768 px")
    await frame.evaluate((element) => { element.style.width = "400px" })
    const problems = ["document 400, expected 768"]
    expect(await rendered(frame.contentFrame().locator("html"), async () => documentProblems(await readDocument(frame), 768), sameValue(problems))).toEqual(problems)
  })
})

// P5: the session pill's box, its ancestors' boxes and the computed styles that decide its painted edge.
async function readPill(page: Page) {
  return badge(page, session).evaluate((element, limit) => {
    const style = getComputedStyle(element)
    const boxes = []
    for (let node: Element | null = element; node && boxes.length < limit; node = node.parentElement) {
      const { x, y, width, height } = node.getBoundingClientRect()
      boxes.push({ tag: node.tagName, slot: node.getAttribute("data-slot"), x, y, width, height })
    }
    const names = ["display", "width", "height", "padding", "border", "border-radius", "background-color", "color", "font-family", "font-size",
      "font-weight", "line-height", "letter-spacing", "transform", "transition", "will-change", "opacity", "box-shadow", "outline"]
    return { text: element.textContent, boxes, style: Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)])) }
  }, flows.ancestorLimit)
}

async function productCapture(browser: Browser, deskUrl: string, hover: boolean) {
  const page = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
  try {
    await pinTheme(page)
    await page.clock.setFixedTime(new Date(scene.clock))
    await openProduct(page, deskUrl)
    expect(await readCards(page)).toEqual(expectedCards)
    const mark = revealedMark((await variantsSample(key)).review)
    await checkFooter(page, footerButton)
    expect(await rendered(page, async () => (await readViews(page, mark.selector))[0]?.anchorInView, sameValue(true))).toBe(true)
    const views = await readViews(page, mark.selector)
    const pill = await readPill(page)
    if (hover) await page.locator('[data-slot="sidebar-rail"]').hover()
    await page.mouse.move(0, 0)
    await expect(page.locator('[data-slot="sidebar-rail"]:hover')).toHaveCount(0)
    const png = await page.screenshot(flows.screenshot)
    expect(views).toEqual(revealedViews)
    expect(pill).toEqual(variantPill)
    return { views, pill, digest: createHash("sha256").update(png).digest("hex") }
  } finally {
    await page.close()
  }
}

// One independent capture per group. No repetition depends on a previous test's page or store.
test.describe(filename + " independent captures", () => {
  test.describe.configure({ mode: "default" })
  let baseline: Awaited<ReturnType<typeof productCapture>>

  test.beforeAll(async ({ browser, bundle }) => {
    const server = await startDeskServer(bundle)
    try {
      baseline = await productCapture(browser, server.url, true)
    } finally {
      await server.stop()
    }
  })

  for (let run = 1; run < flows.repetitions; run++) {
    test(`product captures match the baseline, run ${String(run + 1)}`, async ({ browser, deskUrl }) => {
      expect(await productCapture(browser, deskUrl, false)).toEqual(baseline)
    })
  }
})
