import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { parity, scale, scaleArgument } from "../config.ts"
import { expect, type JSHandle, type Page } from "@playwright/test"
import { seedDesk } from "../../../fixtures/prototype-parity/html-extension/uploads.ts"
import { samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import {
  footerButton, layoutItems, mockup, scene, sessions, typeLabels, viewers, widthItems, widths,
} from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { compareLabels, differences, pixels } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels } from "../shared/reference.ts"
import { deskTest } from "../shared/service.ts"
import {
  chooseWidth, frameText, newTabProblems, openNewTab, readFrames, settledFrames, widthControl, widthProblems, type FrameRead,
} from "./frames.ts"
import { checkFooter, reflow, substitutions } from "./checking.ts"
import { panels, scrollList, scrollProblems, scrollToDecision, squeezeLower } from "./scroll.ts"

const test = deskTest()
// An emulated scale of 2 over a native scale of 1 halves every iframe document (measured 385 in a 770 px frame).
// Without --disable-partial-raster the restored page differed from the baseline by 1 pixel (html.png) and 3 pixels
// (html-ket-allapot.png) in 6 of 6 runs, with it by 0 in 6 of 6, on Chrome 160.0.8195.19.
test.use({
  viewport: scene.viewport, colorScheme: scene.colorScheme,
  launchOptions: { args: [scaleArgument, parity.chrome.raster] },
})

const prototype = (key: string) =>
  new URL(`../../../../../docs/artifact/site/proto/index.html?review=${key}`, import.meta.url).href
const badge = (page: Page, text: string) => page.locator('[data-slot="badge"]').filter({ hasText: new RegExp(`^${text}$`) })
const typeBadges = (page: Page) => badge(page, "HTML (?:prototípus|mockup)")
const layoutControl = (page: Page) => page.locator('[aria-label="A két oldal elrendezése"] [data-slot="toggle-group-item"]')

async function readScene(page: Page, frames: number, bridgeAlert: boolean, notes: readonly string[]) {
  const alert = page.getByText("A jelöléshez bővítmény kell", { exact: true })
  // The missing-extension state settles 1500 ms after the capture bridge check starts.
  if (bridgeAlert) await expect(alert).toBeVisible()
  const iframes = page.locator("iframe")
  await expect(iframes).toHaveCount(frames)
  const documents = []
  for (const handle of await iframes.elementHandles()) {
    const content = await handle.contentFrame()
    if (!content) throw new Error("Missing HTML frame")
    await expect(content.locator("#summary")).toBeVisible()
    const document = await content.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio, title: window.document.title }))
    const box = await handle.boundingBox()
    if (!box) throw new Error("Missing HTML frame box")
    expect(Math.abs(box.width - document.width), "iframe document width equals the frame width").toBeLessThan(parity.frameTolerance)
    expect(document.dpr, "iframe DPR").toBe(scale)
    documents.push({ ...document, frameWidth: box.width })
  }
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  return {
    documents,
    widths: await widthControl(page).allInnerTexts(),
    newTab: await page.getByText("Új fülön", { exact: true }).count(),
    tabs: await page.getByRole("tab").allInnerTexts(),
    alert: await alert.count(),
    marks: await Promise.all(notes.map((note) => page.getByText(note, { exact: true }).isVisible())),
  }
}

// The prototype viewer grows when the missing-extension alert appears, and its plain scroll div does
// not measure that growth. Reopening from the inbox mounts the viewer with the alert already there.
async function openPrototype(page: Page, key: string) {
  await page.goto(prototype(key))
  await expect(page.getByText("A jelöléshez bővítmény kell", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await page.locator(`#inbox-row-${key}`).focus()
  await page.keyboard.press("Enter")
}

async function openProduct(page: Page, deskUrl: string, key: string) {
  const { ids } = await seedDesk(deskUrl)
  await page.goto(deskUrl)
  await page.locator(`#inbox-row-${String(ids.get(key))}`).click()
  await page.keyboard.press("Enter")
}

// Each fault is a real change to the viewer that a screenshot comparison has to see.
type Fault = (page: Page) => Promise<JSHandle<() => void>>
const faults: Record<string, Fault> = {
  "an overlay over the viewer": (page) => page.evaluateHandle(() => {
    const overlay = document.createElement("div")
    overlay.style.cssText = "position:fixed;left:300px;top:300px;width:200px;height:100px;background:rgba(255,0,0,.3)"
    document.body.append(overlay)
    return () => { overlay.remove() }
  }),
  "a missing width control": (page) => page.evaluateHandle(() => {
    const marker = document.createComment("removed")
    const control = document.querySelector('[aria-label="Nézet szélessége"]')
    if (!control) throw new Error("Missing width control")
    control.replaceWith(marker)
    return () => { marker.replaceWith(control) }
  }),
}

// The iframe can report its new width before the compositor presents it.
// Use the same consecutive-image criterion as Playwright's screenshot assertion.
async function framePixels(page: Page) {
  let previous = await page.screenshot(parity.screenshot)
  for (;;) {
    const current = await page.screenshot(parity.screenshot)
    if (previous.equals(current)) return pixels(current)
    previous = current
  }
}

async function verifyWidthFault(page: Page, frames: number) {
  const frame = page.locator("iframe").first()
  const original = await framePixels(page)
  const width = await frame.evaluate(element => {
    const prior = element.style.width
    element.style.width = "400px"
    return prior
  })
  try {
    const document = frame.contentFrame().locator("html")
    const viewport = () => document.evaluate(element => element.ownerDocument.defaultView?.innerWidth)
    expect(await rendered(document, viewport, sameValue(400))).toBe(400)
    expect(differences(original, await framePixels(page), [footerButton]), "a frame of the wrong width").toBeGreaterThan(0)
  } finally {
    await frame.evaluate((element, value) => { element.style.width = value }, width)
  }
  await settledFrames(page, "fit", frames)
  expect(differences(original, await framePixels(page), [footerButton])).toBe(0)
}

test("constructed faults are rejected by the frame, tab and scroll checks", () => {
  const read = { width: 768, dpr: scale, frameWidth: 768, overflow: 0, client: 770 } satisfies FrameRead
  expect(widthProblems([read], "fit", 1)).toEqual([])
  expect(widthProblems([{ ...read, width: 385 }], "fit", 1)).not.toEqual([])
  expect(widthProblems([{ ...read, dpr: scale / 2 }], "fit", 1)).not.toEqual([])
  expect(widthProblems([{ ...read, width: 400, frameWidth: 400 }], "fit", 1)).not.toEqual([])
  expect(widthProblems([read, read], "fit", 1)).not.toEqual([])
  const wide = { ...read, width: 1280, frameWidth: 1280, overflow: 512, client: 770 }
  expect(widthProblems([wide], 1280, 1)).toEqual([])
  expect(widthProblems([{ ...wide, width: 640 }], 1280, 1)).not.toEqual([])
  expect(widthProblems([wide], 768, 1)).not.toEqual([])
  expect(widthProblems([{ ...wide, overflow: 0 }], 1280, 1)).not.toEqual([])
  expect(widthProblems([{ ...read, overflow: 30 }], "fit", 1)).not.toEqual([])

  const before = { top: 0, lower: 0 }
  expect(scrollProblems({ before, after: { top: 120, lower: 0 } }, "top")).toEqual([])
  expect(scrollProblems({ before, after: { top: 0, lower: 0 } }, "top")).not.toEqual([])
  expect(scrollProblems({ before, after: { top: 120, lower: 1 } }, "top")).not.toEqual([])
  expect(scrollProblems({ before, after: { top: 120, lower: 0 } }, "lower")).not.toEqual([])
  expect(scrollProblems({ before: { top: 136, lower: 0 }, after: { top: 130, lower: 40 } }, "lower")).not.toEqual([])

  const tab = { title: "Kosár | Zöldpolc", text: "Kosár" }
  expect(newTabProblems(tab, "Kosár | Zöldpolc", "Kosár")).toEqual([])
  expect(newTabProblems(tab, "Kosár | Zöldpolc", "Régi kosár")).not.toEqual([])
  expect(newTabProblems({ ...tab, title: "" }, "Kosár | Zöldpolc", "Kosár")).not.toEqual([])
  expect(newTabProblems({ title: tab.title, text: "" }, "Kosár | Zöldpolc", "")).not.toEqual([])
})

for (const { filename, key, session, frames, bridgeAlert, rectangles } of viewers) {
  test(`${filename}: ${key} matches the prototype at DPR 2`, async ({ page, browser, deskUrl }) => {
    const snapshot = await samples()
    const sample = snapshot.reviews.find(({ id }) => id === key)
    if (!sample) throw new Error(`Missing sample ${key}`)
    const notes = sample.markers.map(({ note }) => note)
    const name = sessions[session]
    await page.clock.setFixedTime(new Date(scene.clock))
    await openPrototype(page, key)
    const reference = await readScene(page, frames, bridgeAlert, notes)
    await checkFooter(page, "reference", footerButton)
    const original = pixels(await capture(page, "html-extension", "reference", filename))
    expect([original.width, original.height]).toEqual([scene.png.width, scene.png.height])
    const names = await labels(badge(page, name))
    const bounds = await glyphBounds(page, badge(page, name), [session], original, names)
    console.log("OA2", filename, JSON.stringify(bounds))

    const probe = await browser.newPage({ viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme })
    await probe.clock.setFixedTime(new Date(scene.clock))
    await openPrototype(probe, key)
    expect(await readScene(probe, frames, bridgeAlert, notes)).toEqual(reference)
    await reflow(probe, substitutions(snapshot.issues))
    await checkFooter(probe, "reference", footerButton)
    const expected = await labels(badge(probe, session))
    await verifyWidthFault(probe, frames)
    const checking = pixels(await probe.screenshot(parity.screenshot))
    for (const [fault, inject] of Object.entries(faults)) {
      const restore = await inject(probe)
      const broken = pixels(await probe.screenshot(parity.screenshot))
      expect(differences(checking, broken, [footerButton]), fault).toBeGreaterThan(0)
      await restore.evaluate((reset) => { reset() })
    }
    expect(differences(checking, pixels(await probe.screenshot(parity.screenshot)), [footerButton])).toBe(0)
    await probe.close()

    await openProduct(page, deskUrl, key)
    const result = await readScene(page, frames, bridgeAlert, notes)
    await checkFooter(page, "result", footerButton)
    const actual = pixels(await capture(page, "html-extension", "result", filename))
    const raw = differences(original, actual, [])
    const outside = differences(checking, actual, [footerButton])
    console.log(filename, JSON.stringify({ reference, result, raw, outside }))
    expect(result).toEqual(reference)
    expect(result.marks.every(Boolean)).toBe(true)
    expect(compareLabels(expected, await labels(badge(page, session)))).toEqual([])
    expect(bounds).toEqual(rectangles)
    expect(outside, "different pixels outside the footer button").toBe(0)
  })
}

async function exercise(page: Page, frames: number, headings: readonly string[], note: string) {
  await expect(page.locator("iframe")).toHaveCount(frames)
  for (const heading of headings) await expect(page.getByRole("heading", { level: 2, name: heading, exact: true })).toHaveCount(1)
  expect(await typeBadges(page).allInnerTexts()).toEqual(Array.from({ length: frames }, () => typeLabels.prototype))
  expect(await widthControl(page).allInnerTexts()).toEqual(widthItems)

  // The new tab first: it must show the very page of its frame, whatever width the frame has later.
  const tabs = []
  const texts = []
  for (let index = 0; index < frames; index++) {
    const text = await frameText(page, index)
    const tab = await openNewTab(page, index)
    expect(newTabProblems(tab, "Kosár | Zöldpolc", text)).toEqual([])
    texts.push(text)
    tabs.push({ title: tab.title, sameAsFrame: true })
  }
  expect(new Set(texts).size, "every pane opens its own page").toBe(frames === 2 ? 2 : 1)

  const shared = []
  for (const label of ["390 px", "768 px", "1280 px", "Illesztés"]) {
    const expected = label === "Illesztés" ? "fit" : widths.find((width) => `${String(width)} px` === label)
    if (expected === undefined) throw new Error(`Unknown width ${label}`)
    const reads = await chooseWidth(page, label, expected, frames)
    expect(new Set(reads.map(({ width }) => width)).size, "both panes follow the one width").toBe(1)
    shared.push({ label, reads })
  }

  const layouts = []
  if (frames === 2) {
    expect(await layoutControl(page).allInnerTexts()).toEqual(layoutItems)
    const box = async () => Promise.all([0, 1].map(async (index) => page.locator("iframe").nth(index).boundingBox()))
    for (const label of ["Egymás alatt", "Egymás mellett"]) {
      await layoutControl(page).filter({ hasText: label }).click()
      const reads = await settledFrames(page, "fit", frames)
      const [first, second] = await box()
      if (!first || !second) throw new Error("Missing frame box")
      layouts.push({ label, reads, stacked: second.y > first.y, sameColumn: second.x === first.x })
    }
    expect(layouts.map(({ stacked }) => stacked)).toEqual([true, false])
  }

  const found = panels(page, note)
  await expect(found.top).toHaveCount(1)
  await expect(found.lower).toHaveCount(1)
  const decide = page.getByRole("button", { name: "Egyik sem jó", exact: true })
  const toDecision = await scrollToDecision(page, found, decide)
  await squeezeLower(page, found, 60)
  const toList = await scrollList(page, found)
  expect(scrollProblems(toDecision, "top"), "top tabs panel scroll").toEqual([])
  expect(scrollProblems(toList, "lower"), "marks list scroll").toEqual([])
  return { tabs, shared, layouts, scrolls: { toDecision, toList } }
}

for (const { filename, key, frames, headings } of viewers) {
  test(`${filename}: labels, shared width, fit, new tab and scrolling match the prototype`, async ({ page, deskUrl }) => {
    const sample = (await samples()).reviews.find(({ id }) => id === key)
    const note = sample?.markers[0]?.note
    if (!note) throw new Error(`Missing sample note for ${key}`)
    await page.clock.setFixedTime(new Date(scene.clock))
    await page.goto(prototype(key))
    await expect(page.getByText("A jelöléshez bővítmény kell", { exact: true })).toBeVisible()
    const reference = await exercise(page, frames, headings, note)

    await openProduct(page, deskUrl, key)
    await expect(page.getByText("A jelöléshez bővítmény kell", { exact: true })).toBeVisible()
    const result = await exercise(page, frames, headings, note)
    console.log(filename, JSON.stringify({ reference, result }))
    expect(result).toEqual(reference)

    // Faults on the live product page: the checks above have to see each of them.
    const before = await settledFrames(page, "fit", frames)
    await page.locator("iframe").first().evaluate((frame) => { frame.style.width = "400px" })
    expect(widthProblems(await readFrames(page), "fit", frames)).not.toEqual([])
    await page.locator("iframe").first().evaluate((frame, width) => { frame.style.width = width }, "")
    expect(await rendered(page, () => readFrames(page), sameValue(before))).toEqual(before)
  })
}

test("the HTML mockup label shows on every variants card", async ({ page, deskUrl }) => {
  await page.clock.setFixedTime(new Date(scene.clock))
  await page.goto(prototype(mockup.key))
  await expect(typeBadges(page)).toHaveCount(mockup.cards)
  const reference = await typeBadges(page).allInnerTexts()
  await openProduct(page, deskUrl, mockup.key)
  await expect(typeBadges(page)).toHaveCount(mockup.cards)
  const result = await typeBadges(page).allInnerTexts()
  expect(reference).toEqual(Array.from({ length: mockup.cards }, () => typeLabels.mockup))
  expect(result).toEqual(reference)
  expect(result).not.toContain(typeLabels.prototype)
})
