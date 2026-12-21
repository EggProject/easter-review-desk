import { startDeskServer } from "../../app-routes/server.ts"
import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { htmlEvidence, parity, scale, scaleArgument } from "../config.ts"
import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, type Browser, type JSHandle, type Locator, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { seedDesk } from "../../../fixtures/prototype-parity/html-extension/uploads.ts"
import { revealedMark, variantsSample } from "../../../fixtures/prototype-parity/html-extension/variants.ts"
import { footerButton, scene, typeLabels, widthItems } from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { dialogWidths, variantsScene } from "../../../goldens/prototype-parity/html-extension/variants.ts"
import { compareLabels, differences, pixels, type Raster, type Rectangle } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels } from "../shared/reference.ts"
import { deskTest, seededTest } from "../shared/service.ts"
import { checkFooter, reflow, substitutions, type Substitutions } from "./checking.ts"
import { newTabProblems } from "./frames.ts"
import { prototypeFile } from "./reference.ts"

const test = deskTest()
// An emulated scale of 2 over a native scale of 1 halves every iframe document: the native scale is forced as well.
test.use({
  viewport: scene.viewport, colorScheme: scene.colorScheme,
  launchOptions: { args: [scaleArgument] },
})

const { key, session, sessionName, filename } = variantsScene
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
    ...(Math.abs(read.width - read.frameWidth) < parity.frameTolerance ? [] : [`document ${String(read.width)} in a ${String(read.frameWidth)} frame`]),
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

const rgba = (value: number | undefined) => value === undefined ? [] : [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24]

function differingPixels(reference: Raster, result: Raster, masks: readonly Rectangle[], limit = parity.differenceSamples) {
  const list = []
  for (let i = 0; i < reference.data.length && list.length < limit; i++) {
    if (reference.data[i] === result.data[i]) continue
    const x = i % reference.width
    const y = Math.floor(i / reference.width)
    if (masks.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)) continue
    list.push({ x, y, reference: rgba(reference.data[i]), result: rgba(result.data[i]) })
  }
  return list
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
  }, parity.ancestorLimit)
}

// P4 (#268): the checking prototype whose first card frame reveals the mark through the prototype's own reveal message.
async function revealedControl(
  browser: Browser, map: Substitutions, reference: Awaited<ReturnType<typeof readCards>>, mark: ReturnType<typeof revealedMark>,
  prepare: (page: Page) => Promise<unknown> = () => Promise.resolve(),
) {
  const control = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
  await control.clock.setFixedTime(new Date(scene.clock))
  await control.goto(prototypeFile(key))
  expect(await readCards(control)).toEqual(reference)
  await reflow(control, map)
  await checkFooter(control, "reference", footerButton)
  const before = await readViews(control, mark.selector)
  await prepare(control)
  await cards(control).first().locator("iframe").evaluate((frame, id) => {
    if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow) throw new Error("Missing card frame window")
    frame.contentWindow.postMessage({ desk: "reveal", id }, "*")
  }, mark.id)
  expect(await rendered(control, async () => (await readViews(control, mark.selector))[0]?.anchorInView, sameValue(true))).toBe(true)
  const views = await readViews(control, mark.selector)
  const pill = await readPill(control)
  const png = await control.screenshot(parity.screenshot)
  await control.close()
  return { before, views, pill, png, raster: pixels(png) }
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

// Each fault is a real change to the scene that a screenshot comparison has to see.
type Fault = (page: Page) => Promise<JSHandle<() => void>>
const faults: Record<string, Fault> = {
  "an overlay over the cards": (page) => page.evaluateHandle(() => {
    const overlay = document.createElement("div")
    overlay.style.cssText = "position:fixed;left:300px;top:300px;width:200px;height:100px;background:rgba(255,0,0,.3)"
    document.body.append(overlay)
    return () => { overlay.remove() }
  }),
  "a card frame of the wrong width": (page) => page.evaluateHandle(() => {
    const frame = document.querySelector('[data-slot="card"] iframe')
    if (!(frame instanceof HTMLElement)) throw new Error("Missing card frame")
    const width = frame.style.width
    frame.style.width = "200px"
    return () => { frame.style.width = width }
  }),
  "a recommendation on the second card": (page) => page.evaluateHandle(() => {
    const first = [...document.querySelectorAll('[data-slot="card"] [data-slot="badge"]')].find((badge) => badge.textContent === "Javasolt")
    const second = document.querySelectorAll('[data-slot="card"]')[1]?.querySelector('[data-slot="badge"]')
    if (!first || !second) throw new Error("Missing card badge")
    const copy = document.createElement("span")
    copy.className = first.className
    copy.textContent = first.textContent
    second.after(copy)
    return () => { copy.remove() }
  }),
  "the prototype type label on a mockup card": (page) => page.evaluateHandle((wrong) => {
    const label = [...document.querySelectorAll('[data-slot="card"] [data-slot="badge"]')].find((badge) => badge.textContent === "HTML mockup")
    if (!label) throw new Error("Missing type label")
    label.textContent = wrong
    return () => { label.textContent = "HTML mockup" }
  }, typeLabels.prototype),
}

test("constructed faults are rejected by the document width check", () => {
  const read = { width: 344, dpr: scale, frameWidth: 344 + parity.frameTolerance / 5, layout: "summary-right", title: "Kosár" } satisfies DocumentRead
  expect(documentProblems(read, "fit")).toEqual([])
  expect(documentProblems({ ...read, width: 172 }, "fit")).not.toEqual([])
  expect(documentProblems({ ...read, dpr: scale / 2 }, "fit")).not.toEqual([])
  expect(documentProblems({ ...read, width: 768, frameWidth: 768 }, 768)).toEqual([])
  expect(documentProblems({ ...read, width: 385, frameWidth: 770 }, 768)).not.toEqual([])
  expect(documentProblems(read, 390)).not.toEqual([])
})

test(`${filename}: ${key} matches the prototype at DPR 2`, async ({ page, browser, deskUrl }) => {
  const { review: sample, issues } = await variantsSample(key)
  const mark = revealedMark(sample)
  await page.clock.setFixedTime(new Date(scene.clock))
  await page.goto(prototypeFile(key))
  const reference = await readCards(page)
  await checkFooter(page, "reference", footerButton)
  const prototypeViews = await readViews(page, mark.selector)
  const original = pixels(await capture(page, "html-extension", "reference", filename))
  expect([original.width, original.height]).toEqual([scene.png.width, scene.png.height])
  const names = await labels(badge(page, sessionName))
  const bounds = await glyphBounds(page, badge(page, sessionName), [session], original, names)
  console.log("OA2", filename, JSON.stringify(bounds))

  // The checking prototype: the same page with the allowed substitutions only, then every fault against it.
  const probe = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
  await probe.clock.setFixedTime(new Date(scene.clock))
  await probe.goto(prototypeFile(key))
  expect(await readCards(probe)).toEqual(reference)
  await reflow(probe, substitutions(issues))
  await checkFooter(probe, "reference", footerButton)
  // P5: the label measurement replaces and restores the pill's children, which repaints its left edge one colour level apart, so it follows every capture.
  const checking = pixels(await probe.screenshot(parity.screenshot))
  for (const [fault, inject] of Object.entries(faults)) {
    const restore = await inject(probe)
    const broken = pixels(await probe.screenshot(parity.screenshot))
    expect(differences(checking, broken, [footerButton]), fault).toBeGreaterThan(0)
    await restore.evaluate((reset) => { reset() })
    // The frame document follows its frame asynchronously, so the restored page settles before it has to equal the baseline.
    expect(await rendered(probe, async () => differences(checking, pixels(await probe.screenshot(parity.screenshot)), [footerButton]), sameValue(0)), `${fault} restored`).toBe(0)
  }
  const expected = await labels(badge(probe, session))
  await probe.close()
  const control = await revealedControl(browser, substitutions(issues), reference, mark)
  const controlFolder = join(htmlEvidence, "revealed-control")
  await mkdir(controlFolder, { recursive: true })
  await writeFile(join(controlFolder, filename), control.png)

  await openProduct(page, deskUrl)
  const result = await readCards(page)
  await checkFooter(page, "result", footerButton)
  expect(await rendered(page, async () => (await readViews(page, mark.selector))[0]?.anchorInView, sameValue(true)), "the product reveals the first mark").toBe(true)
  const productViews = await readViews(page, mark.selector)
  const actual = pixels(await capture(page, "html-extension", "result", filename))
  const raw = differences(original, actual, [])
  const outside = differences(checking, actual, [footerButton])
  const revealed = differences(control.raster, actual, [footerButton])
  const views = { prototype: prototypeViews, control: control.before, revealed: control.views, product: productViews }
  console.log(filename, JSON.stringify({ reference, result, raw, outside, revealed, views }))
  console.log("P5", filename, JSON.stringify({ pill: control.pill, differing: differingPixels(control.raster, actual, [footerButton]) }))
  test.info().annotations.push({
    type: "accepted functional deviation (P4, #268)",
    description: `${String(outside)} pixels outside the footer button differ from the unrevealed checking prototype; ${String(revealed)} from the revealed control`,
  })

  // P4: the prototype leaves every frame at its origin, the product reveals the first mark, and the control reproduces that reveal.
  const origin = variantsScene.layouts.map(() => ({ scrollX: 0, scrollY: 0 }))
  expect(prototypeViews.map(({ scrollX, scrollY }) => ({ scrollX, scrollY })), "prototype frame offsets").toEqual(origin)
  expect(prototypeViews[0]?.anchorInView, "the prototype mark outside its frame").toBe(false)
  expect(control.before, "the control before its reveal").toEqual(prototypeViews)
  expect(productViews, "product frames against the revealed control").toEqual(control.views)
  expect(outside, "the reveal differs from the unrevealed prototype").toBeGreaterThan(0)

  // The input decides the output: every card shows its sample option, one recommendation on the first card.
  sample.options.forEach(({ label, description, recommended }, index) => {
    const card = result[index]
    expect(card?.text, label).toContain(label)
    expect(card?.text, label).toContain(description)
    expect(card?.badges.includes("Javasolt"), `${label} recommended`).toBe(recommended)
    expect(card?.badges.filter((text) => text === typeLabels.mockup), `${label} type label`).toHaveLength(1)
    expect(card?.frameTitle).toBe(label)
    expect(card?.document.layout).toContain(variantsScene.layouts[index])
    expect(card?.controls).toEqual([`${label}: Ezt választom`, `${label} nagyítása`])
  })
  expect(sample.options.map(({ recommended }) => recommended).indexOf(true)).toBe(variantsScene.recommended)
  expect(sample.options.filter(({ recommended }) => recommended)).toHaveLength(1)
  expect(result.flatMap(({ badges }) => badges).filter((text) => text === "Javasolt")).toHaveLength(1)
  expect(result).toEqual(reference)
  expect(compareLabels(expected, await labels(badge(page, session)))).toEqual([])
  expect(bounds).toEqual(variantsScene.rectangles)
  expect(revealed, "different pixels outside the footer button against the revealed control").toBe(0)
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

// Each option gets its own copy of the seeded desk. Both sides still show every
// card and the full selector in sample order, but never inherit another dialog.
const variantTest = seededTest(seedDesk, queue.clock)

async function observeOption(page: Page, review: VariantsSample, index: number, navigate: () => Promise<unknown>) {
  await page.clock.setFixedTime(new Date(scene.clock))
  await navigate()
  const types = badge(page, "HTML (?:prototípus|mockup)")
  const expectedBadges = review.options.map(() => typeLabels.mockup)
  await expect(types).toHaveText(expectedBadges, { useInnerText: true })
  expect(await types.allInnerTexts()).toEqual(expectedBadges)
  return inspectVariant(page, review, index)
}

for (const [index, layout] of variantsScene.layouts.entries()) {
  variantTest(`${filename}: ${layout} labels, enlargement, shared width, fit and new tab match the prototype`, async ({ browser, page, deskUrl, seed }) => {
    const { review } = await variantsSample(key)
    expect(review.options).toHaveLength(variantsScene.layouts.length)
    const label = review.options[index]?.label
    if (!label) throw new Error(`Missing label for ${layout}`)

    // Each side observes page events in its own context.
    const control = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
    try {
      const [reference, result] = await Promise.all([
        variantTest.step(`prototype: ${label}`, () => observeOption(control, review, index, () => control.goto(prototypeFile(key)))),
        variantTest.step(`product: ${label}`, () => observeOption(page, review, index, () => openReview(page, deskUrl, seed.ids))),
      ])
      console.log(filename, JSON.stringify({ index, reference, result }))
      expect(result).toEqual(reference)
      expect(result.layout).toContain(layout)
      expect(result.pressed.filter(([, state]) => state === "true").map(([name]) => name)).toEqual([label])
    } finally {
      await control.close()
    }
  })
}

variantTest(`${filename}: detects an enlarged frame forced to the wrong width`, async ({ page, deskUrl, seed }) => {
  const { review } = await variantsSample(key)
  await page.clock.setFixedTime(new Date(scene.clock))
  await openReview(page, deskUrl, seed.ids)
  const { panel, frame } = await enlarge(page, 0, review.options[0]?.label ?? "")
  await selectWidth(panel, frame, "768 px")
  await frame.evaluate((element) => { element.style.width = "400px" })
  expect(await rendered(frame.contentFrame().locator("html"), async () => documentProblems(await readDocument(frame), 768), sameValue(["document 400, expected 768"]))).toEqual(["document 400, expected 768"])
})

async function controlScene(browser: Browser) {
  const { review: sample, issues } = await variantsSample(key)
  const mark = revealedMark(sample)
  const map = substitutions(issues)
  const first = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
  try {
    await first.clock.setFixedTime(new Date(scene.clock))
    await first.goto(prototypeFile(key))
    const reference = await readCards(first)
    return { reference, map, mark }
  } finally {
    await first.close()
  }
}

type Control = Awaited<ReturnType<typeof controlScene>>

async function productCapture(browser: Browser, deskUrl: string, { reference, mark }: Control, hover: boolean) {
  const page = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
  try {
    await page.clock.setFixedTime(new Date(scene.clock))
    await openProduct(page, deskUrl)
    expect(await readCards(page)).toEqual(reference)
    await checkFooter(page, "result", footerButton)
    expect(await rendered(page, async () => (await readViews(page, mark.selector))[0]?.anchorInView, sameValue(true))).toBe(true)
    const views = await readViews(page, mark.selector)
    const pill = await readPill(page)
    if (hover) await page.locator('[data-slot="sidebar-rail"]').hover()
    await page.mouse.move(0, 0)
    await expect(page.locator('[data-slot="sidebar-rail"]:hover')).toHaveCount(0)
    const png = await page.screenshot(parity.screenshot)
    return { views, pill, png, raster: pixels(png) }
  } finally {
    await page.close()
  }
}

const digest = (png: Buffer) => createHash("sha256").update(png).digest("hex")

async function capturePair(browser: Browser, deskUrl: string, control: Control, hover: boolean) {
  const { map, reference, mark } = control
  const [prototype, product] = await Promise.all([
    revealedControl(browser, map, reference, mark),
    productCapture(browser, deskUrl, control, hover),
  ])
  expect(product.views).toEqual(prototype.views)
  expect(product.pill).toEqual(prototype.pill)
  expect(differences(prototype.raster, product.raster, [footerButton])).toBe(0)
  return { prototype: digest(prototype.png), product: digest(product.png), views: prototype.views, pill: prototype.pill }
}

// One immutable pair per group. No repetition depends on a previous test's page or store.
test.describe(filename + " independent captures", () => {
  test.describe.configure({ mode: "default" })
  let sceneData: Control
  let baseline: Awaited<ReturnType<typeof capturePair>>

  test.beforeAll(async ({ browser, bundle }) => {
    sceneData = await controlScene(browser)
    const server = await startDeskServer(bundle)
    try {
      baseline = await capturePair(browser, server.url, sceneData, true)
    } finally {
      await server.stop()
    }
  })

  for (let run = 1; run < parity.repetitions; run++) {
    test(`same-side captures match the baseline, pair ${String(run + 1)}`, async ({ browser, deskUrl }) => {
      expect(await capturePair(browser, deskUrl, sceneData, false)).toEqual(baseline)
    })
  }
})

test(filename + " label measurement repaints only two pill edge pixels", async ({ browser }) => {
  const { map, reference, mark } = await controlScene(browser)
  const base = await revealedControl(browser, map, reference, mark)
  const measured = await revealedControl(browser, map, reference, mark, (page) => labels(badge(page, session)))
  const differing = differingPixels(base.raster, measured.raster, [], 3)
  expect(measured.pill, "the measured pill keeps its box").toEqual(base.pill)
  expect(measured.views).toEqual(base.views)
  expect(differing, "the label measurement repaints only the two pill edge pixels").toEqual([
    { x: 1062, y: 227, reference: [229, 229, 229, 255], result: [230, 230, 230, 255] },
    { x: 1064, y: 227, reference: [253, 253, 253, 255], result: [254, 254, 254, 255] },
  ])
})
