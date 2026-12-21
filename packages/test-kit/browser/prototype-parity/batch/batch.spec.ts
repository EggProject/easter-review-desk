import { reviewsRoutes } from "@easter-review-desk/contract/http/reviews/group"
import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { desktop, parity, scale } from "../config.ts"
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test"
import { batch } from "../../../fixtures/prototype-parity/batch/batch.ts"
import { type BatchUpload, batchPictures, batchUpload, readBatch, seedBatch } from "../../../fixtures/prototype-parity/batch/seed.ts"
import { agentMark, footerButton, scenes as golden, sessions, wide } from "../../../goldens/prototype-parity/batch/batch.ts"
import { overlayFooter } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { compareLabels, differenceRegions, differences, pixels, type DifferenceRegion, type Raster } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels, openPrototype } from "../shared/reference.ts"
import { zipBytes } from "../../app-routes/zip.ts"
import { deskTest, sampleFiles } from "../shared/service.ts"
import { changedPixels, enclosing, proveOverlayFooter } from "../shell-navigation/footprint.ts"
import { artworkIds, badgeSelector, identify, mismatches, reflowBatch, storedFacts } from "./compare.ts"
import { drawRegion, expectedRegion, geometryMismatches } from "./region.ts"
import { observe, openBatch, parts, play, saveMark, saveWhole, scenes } from "./scenes.ts"
import { scrollAreas, staleThumbs, thumbBoxes, type ScrollArea } from "./thumbs.ts"

interface ComparisonPages {
  reference: Page
  probe: Page
}

const test = deskTest().extend<{ comparisons: ComparisonPages }, { fixture: BatchUpload }>({
  // Each page gets its own storage and clock. The product keeps the standard test page.
  comparisons: async ({ browser, locale, timezoneId }, use) => {
    const open = () => browser.newPage({
      viewport: batch.viewport, deviceScaleFactor: scale, colorScheme: batch.colorScheme, locale, timezoneId,
    })
    const [reference, probe] = await Promise.all([open(), open()])
    try {
      await use({ reference, probe })
    } finally {
      await Promise.all([reference.close(), probe.close()])
    }
  },
  // Only immutable source data is shared. Each Desk still gets a fresh database.
  fixture: [async ({}, use) => { await use(await batchUpload()) }, { scope: "worker" }],
  browser: [async ({ playwright, launchOptions, headless }, use) => {
    const profile = await mkdtemp(join(tmpdir(), "batch-chromium-"))
    try {
      await mkdir(join(profile, "Default"))
      // Browser decorations depend on installed dictionaries. Use the same
      // preference for the reference, comparison probe and application.
      await writeFile(join(profile, "Default", "Preferences"), JSON.stringify({ browser: { enable_spellchecking: false } }))
      const context = await playwright.chromium.launchPersistentContext(profile, { ...launchOptions, headless })
      try {
        const browser = context.browser()
        if (!browser) throw new Error("Missing Chromium browser")
        await use(browser)
      } finally {
        await context.close()
      }
    } finally {
      await rm(profile, { recursive: true, force: true })
    }
  }, { scope: "worker" }],
})
test.use({ viewport: batch.viewport, colorScheme: batch.colorScheme })

async function remove(target: Locator) {
  const restore = await target.evaluateHandle((element) => {
    const marker = document.createComment("removed")
    element.replaceWith(marker)
    return () => { marker.replaceWith(element) }
  })
  return async () => { await restore.evaluate((reset) => { reset() }) }
}

// The elements under the centre of each difference region, read on both pages at DPR 2.
async function locate(page: Page, regions: readonly DifferenceRegion[]) {
  const points = regions.map(({ box }) => ({ x: (box.x + box.width / 2) / scale, y: (box.y + box.height / 2) / scale }))
  return page.evaluate((centres) => centres.map(({ x, y }) => document.elementsFromPoint(x, y).slice(0, 3).map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    const slot = element.getAttribute("data-slot")
    return {
      element: element.tagName.toLowerCase() + (slot ? `[data-slot=${slot}]` : "") + (element.id ? `#${element.id}` : ""),
      className: element.getAttribute("class")?.slice(0, 120) ?? "",
      text: element.textContent.trim().slice(0, 60),
      box: { left, top, width, height },
    }
  })), points)
}

async function reportDifferences(
  testInfo: TestInfo, scene: string, pages: { readonly reference: Page; readonly result: Page },
  shots: { readonly checking: Buffer; readonly actual: Buffer }, regions: readonly DifferenceRegion[], outsideBand: number,
) {
  const [reference, result] = await Promise.all([locate(pages.reference, regions), locate(pages.result, regions)])
  const located = regions.map((region, index) => ({ ...region, reference: reference[index], result: result[index] }))
  const scroll = { reference: await scrollAreas(pages.reference), result: await scrollAreas(pages.result) }
  const report = { scene, count: regions.reduce((sum, { count }) => sum + count, 0), outsideBand, scroll, regions: located }
  console.log("unlocated", JSON.stringify(report))
  await testInfo.attach(`${scene}-checking.png`, { body: shots.checking, contentType: "image/png" })
  await testInfo.attach(`${scene}-actual.png`, { body: shots.actual, contentType: "image/png" })
  await testInfo.attach(`${scene}-differences.json`, { body: JSON.stringify(report, null, 2), contentType: "application/json" })
}

const describeFocus = (page: Page) => page.evaluate(() => {
  const element = document.activeElement
  return element ? `${element.tagName.toLowerCase()}[role=${element.getAttribute("role") ?? ""}] ${element.textContent.trim().slice(0, 40)}` : null
})

// Base UI 1.9.0 measures a scroll area when its viewport resizes or scrolls (ScrollAreaViewport.js:289-293), not when the
// content of a viewport without ScrollArea.Content changes. The prototype's panes are such viewports, so after a scene
// they can still show the thumb of an earlier layout. A real one pixel scroll of each stale viewport and its return let
// Base UI measure it without touching the other panes. A stale viewport that cannot scroll is measured again only by a
// resize, so then a one pixel window resize and its return let Base UI measure every pane.
async function settlePrototype(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].filter((image) => image.currentSrc !== "").map((image) => image.decode()))
  })
  const focus = await page.evaluateHandle(() => document.activeElement)
  const scrolls = () => page.evaluate(() => [...document.querySelectorAll("*")].flatMap((element, index) =>
    element.scrollTop === 0 && element.scrollLeft === 0 ? [] : [[index, element.scrollTop, element.scrollLeft]]))
  const geometry = async () => (await scrollAreas(page)).map(({ left, clientHeight, scrollHeight, content }) => ({ left, clientHeight, scrollHeight, content }))
  const areas = await scrollAreas(page)
  const before = { facts: await observe(page), scrolls: await scrolls(), geometry: await geometry(), focus: await describeFocus(page) }
  const stale = staleThumbs(areas)
  const unscrollable = stale.filter(({ index }) => (areas[index]?.scrollHeight ?? 0) <= (areas[index]?.clientHeight ?? 0))
  const settled = unscrollable.length > 0 ? { resized: await resizeWindow(page, before.geometry) } : { scrolled: await scrollEach(page, stale.map(({ index }) => index)) }
  expect(await rendered(page, async () => staleThumbs(await scrollAreas(page)), sameValue([])), "Base UI measures the final layout").toEqual([])
  const after = { areas: await scrollAreas(page), focus: await describeFocus(page) }
  console.log("settled prototype", JSON.stringify({ stale, ...settled, before: { areas, focus: before.focus }, after }))
  expect(await focus.evaluate((element) => element === document.activeElement), "the focus stays").toBe(true)
  expect(await scrolls(), "the scroll positions stay").toEqual(before.scrolls)
  expect(await geometry(), "the geometry stays").toEqual(before.geometry)
  expect(await observe(page), "the scene stays").toEqual(before.facts)
}

async function scrollEach(page: Page, indexes: readonly number[]) {
  const viewports = page.locator('[data-slot="scroll-area-viewport"]')
  const moves = []
  for (const index of indexes) {
    const moved = await viewports.nth(index).evaluate(async (element) => {
      const scrollTo = (top: number) => new Promise<number>((resolve) => {
        element.addEventListener("scroll", () => { resolve(element.scrollTop) }, { once: true })
        element.scrollTop = top
      })
      const start = element.scrollTop
      const step = start + 1 <= element.scrollHeight - element.clientHeight ? start + 1 : start - 1
      return { start, step: await scrollTo(step), end: await scrollTo(start) }
    })
    expect(moved.step, "the stale viewport scrolls one pixel").not.toBe(moved.start)
    expect(moved.end, "the stale viewport returns").toBe(moved.start)
    moves.push({ index, ...moved })
  }
  return moves
}

async function resizeWindow(page: Page, before: readonly { readonly clientHeight: number }[]) {
  const size = page.viewportSize()
  if (!size) throw new Error("Missing viewport size")
  const frames = () => page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
  }))
  await page.setViewportSize({ width: size.width, height: size.height - 1 })
  await frames()
  const shrunk = await scrollAreas(page)
  expect(shrunk.filter(({ clientHeight }, index) => clientHeight === before[index]?.clientHeight),
    "every scroll viewport follows the window height").toEqual([])
  expect(await rendered(page, async () => staleThumbs(await scrollAreas(page)), sameValue([])), "Base UI measures the shrunk layout").toEqual([])
  const measured = await scrollAreas(page)
  await page.setViewportSize(size)
  await frames()
  expect(await rendered(page, async () => (await scrollAreas(page)).map(({ clientHeight }) => clientHeight), sameValue(before.map(({ clientHeight }) => clientHeight)))).toEqual(before.map(({ clientHeight }) => clientHeight))
  return measured
}

// The open alert dialog blurs the sidebar behind it, so the permitted footer button difference reaches a few pixels
// around the button (issue 83). The product must render the captured overlay again, every changed pixel past the button
// must lie in the measured rectangle, and the shell experiment that swaps only the footer label must reproduce them.
async function proveFooterFootprint(page: Page, checking: Raster, actual: Raster) {
  const again = pixels(await page.screenshot(parity.screenshot))
  expect(changedPixels(actual, again, []), "the product renders the captured overlay again").toEqual([])
  const changed = changedPixels(checking, actual, [footerButton])
  const signed = changed.map(({ x, y }) => {
    const index = y * checking.width + x
    const [from, to] = [checking.data[index] ?? 0, actual.data[index] ?? 0]
    return [x, y, ...[0, 8, 16, 24].map((shift) => ((to >>> shift) & 255) - ((from >>> shift) & 255))]
  })
  console.log("overlay difference", JSON.stringify(signed))
  expect(changed).toHaveLength(overlayFooter.pixels)
  expect(enclosing(footerButton, changed), "the tight rectangle around the button and the changed pixels").toEqual(overlayFooter.rectangle)
  await proveOverlayFooter(page, checking)
}

// The two centre-thumb pixels that differed after a whole-window settlement of sorozat-atnezett.png (issue 83, run132).
const thumbPixels = [{ x: 2072, y: 819 }, { x: 2072, y: 820 }] as const

const frameOf = (page: Page) => parts(page).detail.locator("[data-frame-id]").getAttribute("data-frame-id")

test("sample attachments preserve the upload bytes and archive member order", async () => {
  const first = { name: "kép.png", type: "image/png", bytes: Uint8Array.of(0, 255) }
  const second = { ...first, name: "pictures/empty.png", bytes: new Uint8Array() }
  expect(sampleFiles([])).toEqual([])
  expect(sampleFiles([first])).toEqual([first])
  const files = [second, first]
  expect(sampleFiles(files)).toEqual([{
    name: "upload.zip", type: "application/zip", bytes: Buffer.from(await zipBytes(files)),
  }])
})

test("the comparators reject constructed failures", () => {
  const image = { width: 3, height: 1, data: Uint32Array.of(0, 0, 0) }
  const mask = [{ x: 1, y: 0, width: 1, height: 1 }]
  const changed = { ...image, data: Uint32Array.of(0, 0, 1) }
  expect(differences(image, changed, mask)).toBe(1)
  expect(differences(image, { ...image, data: Uint32Array.of(0, 1, 0) }, mask)).toBe(0)
  expect(() => differences(image, { ...image, width: 1, height: 3 }, mask)).toThrow("Wrong PNG dimensions")
  const grid = { width: 4, height: 2, data: new Uint32Array(8) }
  const spread = { ...grid, data: Uint32Array.of(0xff0000ff, 0, 0, 7, 0, 0xff00ff00, 0, 0) }
  expect(differenceRegions(grid, spread, [{ x: 3, y: 0, width: 1, height: 1 }])).toEqual([{
    box: { x: 0, y: 0, width: 2, height: 2 }, count: 2,
    samples: [
      { x: 0, y: 0, reference: [0, 0, 0, 0], result: [255, 0, 0, 255] },
      { x: 1, y: 1, reference: [0, 0, 0, 0], result: [0, 255, 0, 255] },
    ],
  }])
  expect(differenceRegions(grid, spread, []).map(({ box, count }) => [box.x, count])).toEqual([[0, 2], [3, 1]])
  const label = { text: "s-w22", baseline: 118 }
  for (const actual of [{ ...label, text: "s-w2" }, { ...label, baseline: 119 }]) {
    expect(compareLabels([label], [actual])).toEqual([{ index: 0, expected: label, actual }])
  }
  expect(() => compareLabels([label], [])).toThrow("Wrong session label count")

  const facts = golden["sorozat.png"].facts
  expect(mismatches(facts, { ...facts })).toEqual([])
  expect(mismatches(facts, { ...facts, heading: golden["sorozat-atnezett.png"].facts.heading })).toEqual(["heading"])
  expect(mismatches(facts, { ...facts, marks: facts.marks + " " + facts.marks })).toEqual(["marks"])
  expect(mismatches(facts, { ...facts, whole: batch.wholeNote })).toEqual(["whole"])

  const mark = { n: 2, author: "user" as const, frameId: batch.second, note: batch.markNote, x: 0.1, y: 0.55, w: 0.8, h: 0.2, color: "red" as const, shape: "rect" as const }
  const agent = { ...agentMark, author: "agent" as const }
  const review = { markers: [agent, mark], frames: [] }
  const stored = storedFacts({ ...review, markers: review.markers.map(({ ...marker }) => ({ ...marker })) })
  expect(stored.agent).toHaveLength(1)
  for (const wrong of [
    { ...mark, frameId: batch.first }, { ...mark, x: 0.11 }, { ...mark, note: batch.markNote + " " + batch.wholeNote },
  ]) {
    expect(mismatches(stored, storedFacts({ frames: [], markers: [agent, wrong] }))).toEqual(["user"])
  }
  expect(mismatches(stored, storedFacts({ frames: [], markers: [{ ...agent, note: "másik" }, mark] }))).toEqual(["agent"])

  const bounds = { left: 123.40625, top: 211.1875, width: 390.34375, height: 470.015625 }
  const exact = expectedRegion(bounds, wide)
  const drawn = { bounds, down: exact.down, up: exact.up }
  expect(exact.down.x).not.toBe(bounds.left + bounds.width * wide.start.x)
  expect(geometryMismatches(wide, drawn, exact.region)).toEqual([])
  expect(geometryMismatches(wide, drawn, { ...exact.region, x: exact.region.x + Number.EPSILON })).toEqual(["x"])
  expect(geometryMismatches(wide, drawn, { ...exact.region, w: exact.region.w - Number.EPSILON })).toEqual(["w"])
  expect(geometryMismatches(wide, drawn, { ...exact.region, h: Math.fround(exact.region.h) })).toEqual(["h"])
  expect(geometryMismatches(wide, { ...drawn, down: { ...drawn.down, x: drawn.down.x + 1 / 64 } }, exact.region)).toEqual(["down.x"])
  expect(geometryMismatches(wide, { ...drawn, up: { ...drawn.up, y: drawn.up.y + 1 / 64 } }, exact.region)).toEqual(["up.y"])
  expect(geometryMismatches({ ...wide, end: { ...wide.end, x: wide.end.x + 0.001 } }, drawn, exact.region)).toEqual(["up.x", "w"])

  const layout = { x: 0, y: 0, width: 390, height: 470, objectFit: "fill", objectPosition: "50% 50%", cssWidth: "390px", cssHeight: "470px" }
  const art = [
    { id: "a", alt: "A, 390 px", width: 390, height: 470, svg: "svg-a", png: "png-a" },
    { id: "b", alt: "B, 390 px", width: 390, height: 470, svg: "svg-b", png: "png-b" },
  ]
  const shown = (alt: string, data: string, width = 390) => ({ alt, thumbnail: alt ? null : "B, 390 px nagyítása", width, height: 470, data, layout })
  expect(identify([shown("A, 390 px", "svg-a"), shown("", "svg-b")], art, "svg")).toEqual(["a", "b"])
  expect(identify([shown("A, 390 px", "png-a"), shown("", "png-b")], art, "png")).toEqual(["a", "b"])
  expect(() => identify([shown("", "png-a")], art, "png")).toThrow("Misplaced batch image")
  expect(() => identify([shown("A, 390 px", "png-b")], art, "png")).toThrow("Misplaced batch image A, 390 px shows B, 390 px")
  expect(() => identify([shown("A, 390 px", "")], art, "png")).toThrow("Unmapped batch image A, 390 px")
  expect(() => identify([shown("A, 390 px", "svg-a")], art, "png")).toThrow("Unmapped batch image A, 390 px")
  expect(() => identify([shown("A, 390 px", "png-a", 1440)], art, "png")).toThrow("Wrong natural size of batch image a")

  const fitting: ScrollArea = { left: 540.140625, clientHeight: 632, scrollHeight: 632, content: 560, overflow: false, track: null, inset: 0, thumb: null }
  const overflowing: ScrollArea = { left: 1061.4375, clientHeight: 760, scrollHeight: 1035, content: 1034.890625, overflow: true, track: 760, inset: 2, thumb: 556.59375 }
  expect(staleThumbs([fitting, overflowing])).toEqual([])
  const reasons = (area: ScrollArea) => staleThumbs([fitting, area]).map(({ index, reason }) => [index, reason])
  expect(reasons({ ...fitting, overflow: true, track: 632, inset: 2, thumb: 498.3125 })).toEqual([[1, "overflow"]])
  expect(reasons({ ...overflowing, overflow: false, thumb: null })).toEqual([[1, "overflow"]])
  expect(reasons({ ...overflowing, thumb: null })).toEqual([[1, "thumb"]])
  expect(reasons({ ...overflowing, track: null, thumb: null })).toEqual([[1, "thumb"]])
  expect(reasons({ ...overflowing, thumb: 662.921875 })).toEqual([[1, "height"]])
  expect(reasons({ ...overflowing, thumb: 556.59375 + 1 / 64 })).toEqual([[1, "height"]])
})

for (const scene of scenes) {
  const expected = golden[scene]
  const shell = !expected.facts.fullScreen
  const masks = shell ? [footerButton] : []
  const footer = async (target: Page, name: string) => {
    const button = target.locator("button").filter({ hasText: name })
    await expect(button).toBeVisible()
    await expect(button).toHaveText(name)
    expect(await button.boundingBox()).toEqual({ x: footerButton.x / scale, y: footerButton.y / scale,
      width: footerButton.width / scale, height: footerButton.height / scale })
  }

  // Base UI moves the initial focus into the alert dialog after it becomes visible, so settlement waits for it.
  const settle = async (target: Page) => {
    if (expected.facts.dialog !== null) {
      await expect(parts(target).dialog.getByRole("button", { name: "Mégse", exact: true })).toBeFocused()
    }
    await settlePrototype(target)
  }

  const prepareProbe = async (
    probe: Page, { snapshot }: BatchUpload, pictures: ReturnType<typeof batchPictures>, interact = play,
  ) => {
    const reviewed: string[] = [...batch.approved, batch.first]
    if (expected.user.frameId === batch.second) reviewed.push(batch.second)
    const list = pictures.map(({ id }) => id).filter((id) => !reviewed.includes(id) || id === expected.frame)
    const originals = [...(shell ? list : []), expected.frame, ...reviewed]

    await probe.clock.setFixedTime(new Date(batch.clock))
    await openPrototype(probe)
    await interact(probe, scene)
    expect(await observe(probe)).toEqual(expected.facts)
    if (shell) await footer(probe, "Új tétel érkezése (demó)")
    await reflowBatch(probe, "s-w22", pictures, snapshot.issues)
    if (shell) await settle(probe)
    expect(await artworkIds(probe, pictures, "png")).toEqual(originals)
    const probeBadges = probe.locator(badgeSelector)
    const reference = await labels(probeBadges)
    expect(reference.map(({ text }) => text)).toEqual(["s-w22"])
    const checkingShot = await probe.screenshot({ animations: parity.screenshot.animations })
    const checking = pixels(checkingShot)
    return { originals, checking, checkingShot, probeBadges, reference }
  }

  test(`${scene} rejects a missing heading, changed badge and missing or swapped picture`, async ({ page: probe, fixture }) => {
    const pictures = batchPictures(fixture)
    const { originals, checking, probeBadges, reference } = await prepareProbe(probe, fixture, pictures)
    const shot = async () => pixels(await probe.screenshot({ animations: parity.screenshot.animations }))
    const restoreHeading = await remove(parts(probe).heading)
    expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
    await restoreHeading()
    await probe.evaluate(() => { document.querySelector("[data-slot=badge]:nth-child(3)")?.append("x") })
    expect(compareLabels(reference, await labels(probeBadges))).not.toEqual([])

    const picture = probe.locator("[data-batch-detail] img").first()
    const other = pictures.find(({ id }) => id !== expected.frame)
    if (!other) throw new Error("Missing other picture")
    const missingBase = await shot()
    const restorePicture = await remove(picture)
    expect(await artworkIds(probe, pictures, "png")).not.toEqual(originals)
    expect(differences(missingBase, await shot(), masks)).toBeGreaterThan(0)
    await restorePicture()
    expect(await artworkIds(probe, pictures, "png")).toEqual(originals)
    const swappedBase = await shot()
    await picture.evaluate(async (image, src) => {
      if (!(image instanceof HTMLImageElement)) throw new Error("Expected an image")
      image.src = src
      await image.decode()
    }, "data:image/png;base64," + other.png)
    await expect(artworkIds(probe, pictures, "png")).rejects.toThrow("Misplaced batch image")
    expect(differences(swappedBase, await shot(), masks)).toBeGreaterThan(0)
  })

  async function originalScene(page: Page, fixture: BatchUpload, pictures: ReturnType<typeof batchPictures>, interact: typeof play) {
    await page.clock.setFixedTime(new Date(batch.clock))
    await openPrototype(page)
    await interact(page, scene)
    if (shell) await settle(page)
    const [facts, ids, ratio] = await Promise.all([
      observe(page), artworkIds(page, pictures, "svg"), page.evaluate(() => devicePixelRatio),
    ])
    const headings = new Map<string, string>(fixture.snapshot.reviews.flatMap((review) => review.kind === "batch"
      ? review.frames.map((frame) => [`${frame.page} · ${String(frame.shot.width)} px`, frame.id] as const) : []))
    expect(facts).toEqual(expected.facts)
    expect(headings.get(facts.heading ?? "")).toBe(expected.frame)
    expect(page.viewportSize()).toEqual(batch.viewport)
    expect(ratio).toBe(scale)
    if (shell) await footer(page, "Új tétel érkezése (demó)")
    const original = pixels(await capture(page, "batch", "reference", scene))
    expect([original.width, original.height]).toEqual([desktop.width, desktop.height])
    const badges = page.locator(badgeSelector)
    const names = await labels(badges)
    expect(names.map(({ text }) => text)).toEqual([sessions["s-w22"]])
    expect(await glyphBounds(page, badges, ["s-w22"], original, names)).toEqual(expected.rectangles)
    return { original, ids }
  }

  async function productScene(page: Page, deskUrl: string, fixture: BatchUpload, pictures: ReturnType<typeof batchPictures>, interact: typeof play) {
    const [{ reviewId }] = await Promise.all([seedBatch(deskUrl, fixture), page.clock.setFixedTime(new Date(batch.clock))])
    await page.goto(deskUrl)
    const drawn = await interact(page, scene)
    const [observed, frame, ids, review] = await Promise.all([
      observe(page), frameOf(page), artworkIds(page, pictures, "png"), readBatch(deskUrl, reviewId),
    ])
    expect(frame).toBe(expected.frame)
    if (shell) await footer(page, "Értesítések engedélyezése")
    expect(review.frames).toHaveLength(26)
    const { verdicts, agent, user } = storedFacts(review)
    expect(verdicts[expected.user.frameId]).toEqual(["change", expected.facts.whole || undefined])
    expect(agent).toEqual([{ ...agentMark, color: undefined, shape: undefined }])
    expect(user).toHaveLength(1)
    const [marker] = user
    if (!marker) throw new Error("Missing own mark")
    const { x, y, w, h, ...details } = marker
    expect(details).toEqual({ n: 2, author: "user", ...expected.user })
    expect(geometryMismatches(expected.drawn, drawn, { x, y, w, h })).toEqual([])
    const actualShot = await capture(page, "batch", "result", scene)
    const product = await labels(page.locator(badgeSelector))
    expect(product.map(({ text }) => text)).toEqual(["s-w22"])
    return { observed, ids, actualShot, product }
  }

  test(`${scene} matches the prototype`, async ({ page, comparisons, deskUrl, fixture }, testInfo) => {
    const pictures = batchPictures(fixture)
    const { probe } = comparisons
    // Two simultaneous drags in headed Chrome can lose pointer capture in one tab.
    // Share only the input sequence. Navigation, seeding, layout and captures overlap.
    let previous = Promise.resolve()
    const interact: typeof play = (target, name) => {
      const current = previous.then(() => play(target, name))
      previous = current.then(() => undefined, () => undefined)
      return current
    }
    const [source, reflow, result] = await Promise.all([
      originalScene(comparisons.reference, fixture, pictures, interact),
      prepareProbe(probe, fixture, pictures, interact),
      productScene(page, deskUrl, fixture, pictures, interact),
    ])
    const { original, ids } = source
    const { checking, checkingShot, reference } = reflow
    const { actualShot, observed, product } = result
    expect(ids).toEqual(reflow.originals)
    expect(result.ids).toEqual(ids)
    expect(compareLabels(reference, product)).toEqual([])
    const actual = pixels(actualShot)
    if (expected.facts.dialog !== null) await proveFooterFootprint(page, checking, actual)
    const allowed = expected.facts.dialog === null ? masks : [overlayFooter.rectangle]
    const raw = differences(original, actual, [])
    const outside = differences(checking, actual, allowed)
    console.log(scene, { raw, outside, reflow: differences(original, checking, []) })
    if (shell) {
      const rgba = (raster: Raster, { x, y }: { readonly x: number; readonly y: number }) =>
        [0, 8, 16, 24].map((shift) => ((raster.data[y * raster.width + x] ?? 0) >>> shift) & 255)
      const measurement = {
        scene, thumbs: { reference: await thumbBoxes(probe), result: await thumbBoxes(page) },
        pixels: thumbPixels.map((point) => ({ ...point, reference: rgba(checking, point), result: rgba(actual, point) })),
      }
      console.log("thumb measurement", JSON.stringify(measurement))
      await testInfo.attach(`${scene}-thumbs.json`, { body: JSON.stringify(measurement, null, 2), contentType: "application/json" })
      await testInfo.attach(`${scene}-checking.png`, { body: checkingShot, contentType: "image/png" })
      await testInfo.attach(`${scene}-actual.png`, { body: actualShot, contentType: "image/png" })
    }
    const regions = differenceRegions(checking, actual, allowed)
    if (regions.length > 0) {
      await reportDifferences(testInfo, scene, { reference: probe, result: page },
        { checking: checkingShot, actual: actualShot }, regions,
        differences(checking, actual, [...allowed, { x: 2060, y: 0, width: 40, height: actual.height }]))
    }

    for (const mask of allowed) {
      const adjacent = mask.y * checking.width + mask.x + mask.width
      const changed = checking.data.slice()
      changed[adjacent] = (changed[adjacent] ?? 0) ^ 1
      expect(differences(checking, { ...checking, data: changed }, allowed)).toBe(1)
    }
    expect(observed).toEqual(expected.facts)
    expect(outside, "different pixels outside the allowed mask").toBe(0)
  })
}

async function drawFullScreen(page: Page, deskUrl: string, fixture: BatchUpload) {
  const seeded = await seedBatch(deskUrl, fixture)
  const stored = await readBatch(deskUrl, seeded.reviewId)
  await page.goto(deskUrl)
  await openBatch(page)
  const ui = parts(page)
  const id = await frameOf(page)
  expect(id).toBe(batch.first)
  const frame = stored.frames.find((item) => item.id === id)
  if (!frame) throw new Error("Missing initial frame")
  await expect(ui.picture).toHaveAttribute("src", frame.shot.src)
  const chrome = [
    page.locator("[data-sidebar=sidebar]"), page.locator("header").filter({ has: ui.fullScreen }),
    page.getByRole("heading", { name: /^Átnézett képek/ }), page.locator("[data-batch-list]"),
    page.getByRole("group", { name: "Képszélesség" }), page.getByRole("progressbar"),
  ]
  const exposed = (target: Locator) => target.evaluateAll((nodes) => nodes.some((node) => {
    const rect = node.getBoundingClientRect()
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  }))
  for (const target of chrome) expect(await exposed(target)).toBe(true)
  await ui.fullScreen.click()
  await expect(ui.exit).toBeVisible()
  for (const target of chrome) expect(await exposed(target)).toBe(false)
  await page.getByRole("button", { name: "Változtatni X" }).click()
  const drawn = await drawRegion(page, ui.picture, batch.wide)
  await ui.mark.fill(batch.markNote)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
  expect(await rendered(page, async () => (await readBatch(deskUrl, seeded.reviewId)).markers.length, sameValue(stored.markers.length + 1))).toBe(stored.markers.length + 1)
  const saved = storedFacts(await readBatch(deskUrl, seeded.reviewId))
  expect(saved.agent).toEqual(storedFacts(stored).agent)
  expect(saved.user).toHaveLength(1)
  const [marker] = saved.user
  if (!marker) throw new Error("Missing own mark")
  const { x, y, w, h, ...user } = marker
  expect(user).toEqual({ n: 2, author: "user", frameId: id, note: batch.markNote, color: "blue", shape: "rect" })
  expect(geometryMismatches(wide, drawn, { x, y, w, h })).toEqual([])
  const shifted = { ...wide, start: { ...wide.start, x: wide.start.x + 0.001 } }
  expect(geometryMismatches(shifted, drawn, { x, y, w, h })).toEqual(["down.x", "x", "w"])
  await page.keyboard.press("Escape")
  await expect(ui.exit).toBeHidden()
  for (const target of chrome) expect(await exposed(target)).toBe(true)
  expect(await frameOf(page)).toBe(id)
  await expect(ui.picture).toHaveAttribute("src", frame.shot.src)
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await openBatch(page, "Termék szerkesztése · 1440 px")
  await page.getByRole("button", { name: "Termék szerkesztése, 390 px vissza a szerkesztőbe" }).click()
  await expect(ui.heading).toHaveText(batch.firstHeading)
  expect(await frameOf(page)).toBe(id)
  await expect(ui.detail.getByText(batch.markNote, { exact: true })).toBeVisible()
  expect(storedFacts(await readBatch(deskUrl, seeded.reviewId)).user).toEqual(saved.user)
}

test("full screen: the form saves the exact region on the original picture and reopens", async ({ page, deskUrl, fixture }) => {
  await page.clock.setFixedTime(new Date(batch.clock))
  await drawFullScreen(page, deskUrl, fixture)
})

test("full screen: the same save and reopening in a clean profile without the extension", async ({ browser, deskUrl, fixture }) => {
  const context = await browser.newContext({ viewport: batch.viewport, deviceScaleFactor: scale, colorScheme: batch.colorScheme })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(batch.clock))
  await drawFullScreen(page, deskUrl, fixture)
  expect(await page.evaluate(() => {
    const scope: object = globalThis
    if (!("chrome" in scope) || !scope.chrome || typeof scope.chrome !== "object" || !("runtime" in scope.chrome)) return "undefined"
    const runtime = scope.chrome.runtime
    return runtime && typeof runtime === "object" && "id" in runtime ? typeof runtime.id : "undefined"
  })).toBe("undefined")
  await context.close()
})

async function openSeeded(page: Page, deskUrl: string, fixture: BatchUpload) {
  await page.clock.setFixedTime(new Date(batch.clock))
  const seeded = await seedBatch(deskUrl, fixture)
  await page.goto(deskUrl)
  await openBatch(page)
  return seeded
}

test("OK on an own mark asks first: Mégse keeps the work, Törlöm approves and advances", async ({ page, deskUrl, fixture }) => {
  const { reviewId } = await openSeeded(page, deskUrl, fixture)
  const ui = parts(page)
  await page.keyboard.press("x")
  await saveMark(page, batch.markNote, batch.wide)
  await saveWhole(page, batch.wholeNote)
  const before = storedFacts(await readBatch(deskUrl, reviewId))
  expect(before.verdicts[batch.first]).toEqual(["change", batch.wholeNote])
  expect(before.user.map(({ frameId, note }) => [frameId, note])).toEqual([[batch.first, batch.markNote]])
  await ui.detail.focus()
  await page.keyboard.press("a")
  await expect(ui.dialog).toHaveAccessibleName("Törlöd a kép megjegyzését és 1 jelölését?")
  await expect(ui.dialog).toHaveAccessibleDescription("A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.")
  await expect(ui.dialog.getByRole("button")).toHaveText(["Mégse", "Törlöm"])
  await ui.dialog.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(ui.dialog).toBeHidden()
  expect(storedFacts(await readBatch(deskUrl, reviewId))).toEqual(before)
  await expect(ui.heading).toHaveText(batch.firstHeading)
  await page.keyboard.press("a")
  await ui.dialog.getByRole("button", { name: "Törlöm", exact: true }).click()
  await expect(ui.heading).toHaveText(batch.secondHeading)
  const after = storedFacts(await readBatch(deskUrl, reviewId))
  expect(after.user).toEqual([])
  expect(after.agent).toEqual(before.agent)
  expect(after.verdicts[batch.first]).toEqual(["ok", undefined])
})

test("the rest approves only the remaining pictures, closing persists one decision and the closed series is read-only", async ({ page, deskUrl, fixture }) => {
  const { reviewId } = await openSeeded(page, deskUrl, fixture)
  const ui = parts(page)
  const close = page.getByRole("button", { name: "Lezárás", exact: true })
  await expect(close).toBeDisabled()
  await page.keyboard.press("x")
  await saveMark(page, batch.markNote, batch.wide)
  const before = await readBatch(deskUrl, reviewId)
  const pending = new Set(before.frames.filter(frame => frame.verdict === undefined).map(frame =>
    reviewsRoutes.setFrameResult.replace(":reviewId", encodeURIComponent(reviewId)).replace(":frameId", encodeURIComponent(frame.id))))
  expect(pending.size).toBeGreaterThan(0)
  // Closing stays disabled while the individual frame writes are in flight.
  const approved = page.waitForResponse(response => {
    if (response.request().method() !== "PATCH") return false
    expect(response.status()).toBe(200)
    expect(pending.delete(new URL(response.url()).pathname)).toBe(true)
    return pending.size === 0
  })
  await Promise.all([approved, page.getByRole("button", { name: "A többi rendben", exact: true }).click()])
  await expect(close).toBeEnabled()
  const stored = await readBatch(deskUrl, reviewId)
  expect(stored.frames.filter((frame) => frame.verdict === "ok")).toHaveLength(25)
  expect(stored.frames.find((frame) => frame.id === batch.first)?.verdict).toBe("change")
  expect(stored.rounds.filter((round) => round.outcome !== undefined)).toHaveLength(0)
  const finish = reviewsRoutes.finishBatch.replace(":reviewId", encodeURIComponent(reviewId))
  const [decision] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === finish),
    close.click(),
  ])
  expect(decision.ok()).toBe(true)
  const closed = await readBatch(deskUrl, reviewId)
  expect(closed.rounds.filter(round => round.outcome !== undefined)).toHaveLength(1)
  expect(closed.rounds.at(-1)?.outcome).toBe("accepted-with-changes")
  expect(closed.markers).toEqual(stored.markers)
  expect(closed.frames).toEqual(stored.frames)
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await page.getByRole("group", { name: "Kire vár" }).getByRole("button", { name: "Mind", exact: true }).click()
  await page.getByRole("button", { name: /^Admin oldalak: 13 oldal két szélességben/ }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.detail).toBeVisible()
  await expect(page.getByText("Elfogadva változtatással")).toBeVisible()
  await expect(page.getByRole("button", { name: "Változtatni X" })).toHaveCount(0)
  await expect(ui.detail.getByRole("button", { name: "1. jelölés, Vezérlőpult, 390 px" })).toBeVisible()
  await expect(page.getByRole("alert")).toContainText("25 rendben, 1 változtatás kell")
  await expect(page.getByRole("alert")).toContainText(batch.markNote)
})

test("editing a reopened mark preserves the picture and deleting the last own mark restores it to unreviewed", async ({ page, deskUrl, fixture }) => {
  const { reviewId } = await openSeeded(page, deskUrl, fixture)
  const ui = parts(page)
  const read = async () => storedFacts(await readBatch(deskUrl, reviewId))
  const initial = await read()
  await page.keyboard.press("x")
  await saveMark(page, batch.markNote, batch.wide)
  const created = await read()
  expect(created.user).toHaveLength(1)
  expect(created.agent).toEqual(initial.agent)
  await page.reload()
  await openBatch(page, batch.secondHeading)
  await page.getByRole("button", { name: "Termék szerkesztése, 390 px vissza a szerkesztőbe" }).click()
  expect(await frameOf(page)).toBe(batch.first)
  const drawing = ui.detail.getByRole("button", { name: "2. jelölés, Termék szerkesztése, 390 px" })
  const removeMark = ui.detail.getByRole("button", { name: "2. jelölés törlése" })
  await expect(drawing).toBeVisible()
  await expect(removeMark).toBeVisible()
  await ui.detail.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
  await ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" }).fill(batch.circleNote)
  await ui.colors.getByRole("button", { name: "Zöld" }).click()
  await ui.detail.getByRole("button", { name: "Kör" }).click()
  await ui.save.click()
  await expect(ui.detail.getByText(batch.circleNote, { exact: true })).toBeVisible()
  expect(await read()).toEqual({
    ...created, user: [{ ...created.user[0], note: batch.circleNote, color: "green", shape: "ellipse" }],
  })
  await removeMark.click()
  await expect(drawing).toHaveCount(0)
  await expect(ui.detail.getByText(batch.circleNote, { exact: true })).toHaveCount(0)
  await expect(ui.dialog).toHaveCount(0)
  expect(await read()).toEqual(initial)
  await page.getByRole("button", { name: /vissza a szerkesztőbe/ }).first().click()
  await expect(ui.detail.getByText(agentMark.note, { exact: true })).toBeVisible()
  await expect(ui.detail.getByRole("button", { name: /jelölés (szerkesztése|törlése)/ })).toHaveCount(0)
})
