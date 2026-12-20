import { desktop, parity, scale } from "../config.ts"
import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { expect, type Browser, type Locator, type Page } from "@playwright/test"
import { carousel, type VariantScene } from "../../../fixtures/prototype-parity/ordinary-viewers/variants.ts"
import { seedViewers, viewerUploads } from "../../../fixtures/prototype-parity/ordinary-viewers/uploads.ts"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import * as viewers from "../../../goldens/prototype-parity/ordinary-viewers/viewers.ts"
import * as golden from "../../../goldens/prototype-parity/ordinary-viewers/variants.ts"
import { compareLabels, differences, pixels, type Raster } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels, replaceArtwork } from "../shared/reference.ts"
import { badgeSelector, boxes, openProduct, openPrototype, readArtwork, reflowViewer, settle } from "./scenes.ts"

const mask = viewers.footerButton
const masks = [mask]
const demo = "Új tétel érkezése (demó)"
const notification = "Értesítések engedélyezése"
const css = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale,
})
const png = (source: string) => basename(source, ".svg") + ".png"

interface Fixtures {
  readonly page: Page
  readonly browser: Browser
  readonly deskUrl: string
}

const flipped = (raster: Raster, x: number, y: number): Raster => {
  const data = Uint32Array.from(raster.data)
  data[y * raster.width + x] = (data[y * raster.width + x] ?? 0) ^ 1
  return { ...raster, data }
}

/** A modal dialog hides the page behind it from the accessibility tree, so the button is looked up including hidden nodes. */
async function footerBox(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true, includeHidden: true })
  await expect(button).toBeVisible()
  return button.boundingBox()
}

/** The pointer positions the drag used, in the page's CSS pixels. */
type Drag = {
  readonly start: readonly [number, number]
  readonly end: readonly [number, number]
  /** The picture box at the moment of the drag: the form that appears afterwards moves the dialog. */
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
}

/** The steps of the scene exactly as a person takes them: enlarge, start drawing, drag, type the note. */
async function act(page: Page, scene: VariantScene): Promise<Drag | undefined> {
  if (!scene.enlarge) return undefined
  await page.getByRole("button", { name: `${scene.enlarge} nagyítása` }).click()
  const dialog = page.getByRole("dialog", { name: scene.enlarge })
  await expect(dialog).toBeVisible()
  // The dialog zooms in, so the measured boxes and the drag points wait for the finite animations to end.
  await page.evaluate(async () => {
    const finite = () => document.getAnimations().filter(animation =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime ?? Infinity) &&
      (animation.pending || animation.playState !== "finished"))
    for (let active = finite(); active.length; active = finite()) {
      await Promise.allSettled(active.map(animation => animation.finished))
    }
  })
  await settle(page)
  await expect(dialog).toBeVisible()
  if (scene.draw === undefined) return undefined
  await dialog.getByRole("button", { name: "Jelölés rajzolása" }).click()
  const box = await dialog.locator("img").boundingBox()
  if (!box) throw new Error("Missing variant picture")
  const [from, to] = [scene.draw.from, scene.draw.to].map(([x, y]) => [box.x + x * box.width, box.y + y * box.height] as const)
  if (!from || !to) throw new Error("Missing drag points")
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: parity.steps.variant })
  await page.mouse.up()
  await dialog.getByRole("textbox").fill(scene.draw.note)
  return { start: from, end: to, box }
}

/** What the scene must show, read from the page and not from the screenshot. */
async function prove(page: Page, scene: VariantScene, optionLabels: readonly string[]) {
  const dialog = page.getByRole("dialog")
  // The decision panel repeats the badge, so the one recommendation is counted on the cards.
  const recommendation = page.locator('[data-slot="card-action"]').getByText("Javasolt", { exact: true })
  await expect(recommendation).toHaveCount(1)
  await expect(recommendation).toBeVisible()
  await expect(page.locator("img")).toHaveCount(scene.sources.length)
  if (!scene.enlarge) {
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole("button", { name: /nagyítása$/ })).toHaveCount(optionLabels.length)
    return
  }
  await expect(dialog).toHaveCount(1)
  await expect(dialog.getByRole("heading", { name: scene.enlarge })).toBeVisible()
  const drawing = scene.draw !== undefined
  await expect(dialog.locator("img")).toHaveCount(drawing ? 1 : 2)
  await expect(dialog.getByRole("slider")).toHaveCount(drawing ? 0 : 1)
  await expect(dialog.locator("[data-mark-draft]")).toHaveCount(drawing ? 1 : 0)
  await expect(dialog.getByRole("group", { name: "Változatok" }).locator("[data-pressed]")).toHaveText(scene.enlarge)
  if (!drawing) return
  await expect(dialog.getByRole("button", { name: "Jelölés rajzolása" })).toHaveAttribute("aria-pressed", "true")
  await expect(dialog.getByRole("textbox")).toHaveValue(scene.draw.note)
  await expect(dialog.getByRole("button", { name: "Mentés", exact: true })).toBeEnabled()
  await expect(dialog.getByRole("button", { name: "Mégse", exact: true })).toBeEnabled()
}

/** The draft frame the app computes from the pointer: float32 pointer positions over the picture box, no tolerance. */
async function draftFrame(page: Page, drag: Drag) {
  const { box } = drag
  const fraction = (value: number, origin: number, size: number) => (Math.fround(value) - origin) / size
  const [sx, sy] = [fraction(drag.start[0], box.x, box.width), fraction(drag.start[1], box.y, box.height)]
  const [ex, ey] = [fraction(drag.end[0], box.x, box.width), fraction(drag.end[1], box.y, box.height)]
  const [x, y] = [Math.min(sx, ex), Math.min(sy, ey)]
  const percentage = (value: number) => `${String(value * 100)}%`
  // The browser serializes a style value, so the expectation goes through the same serialization.
  const expected = await page.evaluate((values) => {
    const probe = document.createElement("div")
    const [left, top, width, height] = values
    Object.assign(probe.style, { left, top, width, height })
    return [probe.style.left, probe.style.top, probe.style.width, probe.style.height]
  }, [percentage(x), percentage(y), percentage(Math.max(sx, ex) - x), percentage(Math.max(sy, ey) - y)])
  const actual = await page.locator("[data-mark-draft]").evaluate((node) => {
    if (!(node instanceof HTMLElement)) throw new Error("Expected the draft frame")
    return [node.style.left, node.style.top, node.style.width, node.style.height]
  })
  return { expected, actual }
}

export async function variantScene({ page, browser, deskUrl }: Fixtures, scene: VariantScene) {
  const snapshot = await samples()
  const review = snapshot.reviews.find(({ id }) => id === carousel.sample)
  if (!review || review.kind !== "variants" || !review.current) throw new Error("Missing r-carousel sample")
  const uploads = await viewerUploads(snapshot.reviews)
  const upload = uploads.find((item) => item.review.id === carousel.sample)
  if (!upload) throw new Error("Missing r-carousel upload")

  // The predetermined SVG-to-PNG mapping must name the picture of each card in the prototype's own sample data.
  const optionLabels = review.options.map(({ label }) => label)
  expect(optionLabels).toEqual(Object.keys(carousel.options))
  const shots = [review.current, ...review.options.map((option) => option.shot)]
  expect(shots.map((shot) => basename(shot?.src ?? ""))).toEqual(carousel.cards)
  const bytes = new Map(carousel.cards.map((source) => {
    const asset = upload.files.find((item) => item.name === png(source))
    if (!asset) throw new Error(`Missing upload ${png(source)}`)
    return [source, asset.bytes] as const
  }))
  const originals = scene.sources.map((source) => ({
    ...golden.natural, data: readFileSync(new URL(`../../../fixtures/prototype/media/${source}`, import.meta.url), "base64"),
  }))
  const replacements = scene.sources.map((source) => ({ ...golden.natural, data: Buffer.from(bytes.get(source) ?? []).toString("base64") }))
  expect(replacements.every(({ data }) => data !== "")).toBe(true)
  const sources = replacements.map(({ data }) => "data:image/png;base64," + data)
  const ids = [review.sessionId]
  expect(ids).toEqual(Object.keys(viewers.sessions))
  const view = { viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme } as const
  const pictures = (target: Page): Locator => target.locator("img")

  // The original prototype capture stays untouched.
  await openPrototype(page, carousel.sample)
  await expect(page.getByText(review.options[0]?.label ?? "").first()).toBeVisible()
  expect(await act(page, scene) !== undefined).toBe(scene.draw !== undefined)
  await settle(page)
  expect(page.viewportSize()).toEqual(queue.viewport)
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  await prove(page, scene, optionLabels)
  expect(await readArtwork(pictures(page))).toEqual(originals)
  const original = pixels(await capture(page, "ordinary-viewers", "reference", scene.filename))
  expect([original.width, original.height]).toEqual([desktop.width, desktop.height])
  const badges = page.locator(badgeSelector)
  const names = await labels(badges)
  expect(names.map(({ text }) => text)).toEqual(Object.values(viewers.sessions))
  const measured = await glyphBounds(page, badges, ids, original, names)
  expect(measured).toEqual(golden.rectangles[scene.filename])
  expect(await footerBox(page, demo)).toEqual(css(viewers.footerButton))

  // The checking reference differs from the original only by the allowed substitutions.
  const probe = await browser.newPage(view)
  await openPrototype(probe, carousel.sample)
  await expect(probe.getByText(review.options[0]?.label ?? "").first()).toBeVisible()
  await settle(probe)
  expect(await labels(probe.locator(badgeSelector))).toEqual(names)
  await reflowViewer(probe, ids, snapshot.issues)
  const drag = await act(probe, scene)
  await settle(probe)
  await prove(probe, scene, optionLabels)
  const images = pictures(probe)
  expect(await readArtwork(images)).toEqual(originals)
  const svgBoxes = await boxes(images)
  await replaceArtwork(images, sources)
  await settle(probe)
  expect(await readArtwork(images)).toEqual(replacements)
  expect(await boxes(images)).toEqual(svgBoxes)
  const expected = await labels(probe.locator(badgeSelector))
  expect(expected.map(({ text }) => text)).toEqual(ids)
  const shot = () => probe.screenshot({ animations: parity.screenshot.animations }).then(pixels)
  const checking = await shot()
  const frame = drag ? await draftFrame(probe, drag) : undefined
  if (frame) expect(frame.actual).toEqual(frame.expected)

  // Measure the blur independently on the prototype, changing only the known footer text.
  let footerExperiment = checking
  if (scene.enlarge) {
    const button = probe.getByRole("button", { name: demo, exact: true, includeHidden: true })
    await button.evaluate((element, text) => { element.textContent = text }, notification)
    footerExperiment = await shot()
    expect(differences(checking, footerExperiment, masks)).toBe(51)
    await probe.getByRole("button", { name: notification, exact: true, includeHidden: true })
      .evaluate((element, text) => { element.textContent = text }, demo)
    expect(differences(checking, await shot(), [])).toBe(0)
  }

  // Negative controls
  expect(differences(checking, flipped(checking, 1000, 1000), masks)).toBe(1)
  expect(differences(checking, flipped(checking, mask.x + 1, mask.y + 1), masks)).toBe(0)
  expect(differences(checking, flipped(checking, mask.x + 1, mask.y - 1), masks)).toBe(1)
  expect(differences(checking, flipped(checking, mask.x + mask.width, mask.y + 1), masks)).toBe(1)
  const badge = probe.locator(badgeSelector)
  await badge.evaluate((element) => { element.textContent = "s-w28" })
  expect(compareLabels(expected, await labels(badge)).map(({ index }) => index)).toEqual([0])
  // A dialog can hide the label completely, then no pixel shows the wrong ID and only the measured label rejects it.
  if (measured.length > 0) expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await badge.evaluate((element, id) => { element.textContent = id }, ids[0] ?? "")
  await badge.evaluate((element) => { if (element instanceof HTMLElement) { element.style.position = "relative"; element.style.top = "1px" } })
  expect(compareLabels(expected, await labels(badge)).map(({ index }) => index)).toEqual([0])
  await badge.evaluate((element) => { if (element instanceof HTMLElement) { element.style.position = ""; element.style.top = "" } })
  await replaceArtwork(images, sources.toReversed())
  expect(await readArtwork(images)).not.toEqual(replacements)
  expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await replaceArtwork(images, sources)
  expect(differences(checking, await shot(), [])).toBe(0)
  await images.last().evaluate((element) => { if (element instanceof HTMLElement) element.style.transform = "translateX(1px)" })
  expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await images.last().evaluate((element) => { if (element instanceof HTMLElement) element.style.transform = "" })
  if (frame && drag) {
    const draft = probe.locator("[data-mark-draft]")
    await draft.evaluate((element) => { if (element instanceof HTMLElement) element.style.left = "0%" })
    expect((await draftFrame(probe, drag)).actual).not.toEqual(frame.expected)
    expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  }
  await images.last().evaluate((element) => { element.remove() })
  expect(await readArtwork(images)).not.toEqual(replacements)
  await probe.close()

  // The product, opened as a user does, after the real upload and media serving.
  const saved = await seedViewers(deskUrl, uploads, snapshot.submissions)
  const id = saved.get(carousel.sample)
  if (!id) throw new Error("No saved ID for r-carousel")
  await openProduct(page, deskUrl, id)
  await expect(page.getByText(review.options[0]?.label ?? "").first()).toBeVisible()
  const productDrag = await act(page, scene)
  await settle(page)
  await prove(page, scene, optionLabels)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  expect(await readArtwork(pictures(page))).toEqual(replacements)
  const actual = pixels(await capture(page, "ordinary-viewers", "result", scene.filename))
  const product = await labels(page.locator(badgeSelector))
  expect(product.map(({ text }) => text)).toEqual(ids)
  expect(compareLabels(expected, product)).toEqual([])
  expect(await footerBox(page, notification)).toEqual(css(viewers.footerButton))
  if (productDrag) {
    const productFrame = await draftFrame(page, productDrag)
    expect.soft(productFrame.actual, "draft frame of the product").toEqual(productFrame.expected)
  }
  const raw = differences(original, actual, [])
  const beyondFooterButton = differences(checking, actual, masks)
  const unexplained = differences(footerExperiment, actual, masks)
  console.log(scene.filename, JSON.stringify({ raw, unexplained, beyondFooterButton, reflow: differences(original, checking, []) }))
  expect(beyondFooterButton).toBe(scene.enlarge ? 51 : 0)
  expect(unexplained, "different pixels outside the footer button after reproducing the blur").toBe(0)
}
