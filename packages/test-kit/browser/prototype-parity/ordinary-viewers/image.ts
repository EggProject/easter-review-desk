import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { desktop, parity, scale } from "../config.ts"
import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { expect, type Browser, type Page } from "@playwright/test"
import { keppar as scene } from "../../../fixtures/prototype-parity/ordinary-viewers/viewers.ts"
import { viewerUploads, seedViewers } from "../../../fixtures/prototype-parity/ordinary-viewers/uploads.ts"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import * as golden from "../../../goldens/prototype-parity/ordinary-viewers/viewers.ts"
import { compareLabels, differences, pixels, type Raster } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels, replaceArtwork } from "../shared/reference.ts"
import {
  badgeSelector, boxes, columns, footer, openProduct, openPrototype, pictures, readArtwork, reflowViewer,
  scrollGeometry, selectedWidth, settle,
} from "./scenes.ts"

const masks = [golden.footerButton]
const demo = "Új tétel érkezése (demó)"
const notification = "Értesítések engedélyezése"
const css = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale,
})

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

export async function keppar({ page, browser, deskUrl }: Fixtures) {
  const snapshot = await samples()
  const price = snapshot.reviews.find((review) => review.id === scene.sample)
  if (!price || !("sides" in price)) throw new Error("Missing r-price sample")
  const uploads = await viewerUploads(snapshot.reviews)
  const upload = uploads.find(({ review }) => review.id === scene.sample)
  if (!upload) throw new Error("Missing r-price upload")

  // The predetermined SVG-to-PNG mapping must name the 390 shot of each side in the prototype's own sample data.
  for (const { alt, source, upload: png } of scene.artwork) {
    const shot = price.sides.find((side) => side.label === alt)?.shots.find((candidate) => candidate.width === scene.width)
    expect(basename(shot?.src ?? ""), `source of ${alt}`).toBe(source)
    expect(png).toBe(basename(source, ".svg") + ".png")
  }
  const originals = scene.artwork.map(({ source }) => ({
    ...golden.keppar.natural,
    data: readFileSync(new URL(`../../../fixtures/prototype/media/${source}`, import.meta.url), "base64"),
  }))
  const replacements = scene.artwork.map(({ upload: name }) => {
    const asset = upload.files.find((item) => item.name === name)
    if (!asset) throw new Error(`Missing upload ${name}`)
    return { ...golden.keppar.natural, data: Buffer.from(asset.bytes).toString("base64") }
  })
  const sources = replacements.map(({ data }) => "data:image/png;base64," + data)
  const ids = [price.sessionId]
  expect(ids).toEqual(Object.keys(golden.sessions))

  const view = { viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme } as const

  // The original prototype capture stays untouched.
  await openPrototype(page, scene.sample)
  await expect(selectedWidth(page)).toHaveText(`${String(scene.width)} px`)
  await settle(page)
  expect(page.viewportSize()).toEqual(queue.viewport)
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  expect(await readArtwork(page.locator(pictures))).toEqual(originals)
  const original = pixels(await capture(page, "ordinary-viewers", "reference", scene.filename))
  expect([original.width, original.height]).toEqual([desktop.width, desktop.height])
  const badges = page.locator(badgeSelector)
  const names = await labels(badges)
  const sessions: Readonly<Record<string, string>> = golden.sessions
  expect(names.map(({ text }) => text)).toEqual(ids.map((id) => sessions[id]))
  expect(await glyphBounds(page, badges, ids, original, names)).toEqual(golden.rectangles[scene.filename])
  expect(await footer(page, demo)).toEqual(css(golden.footerButton))

  // The checking reference differs from the original only by the allowed substitutions.
  const probe = await browser.newPage(view)
  await openPrototype(probe, scene.sample)
  await expect(selectedWidth(probe)).toHaveText(`${String(scene.width)} px`)
  await settle(probe)
  expect(await labels(probe.locator(badgeSelector))).toEqual(names)
  await reflowViewer(probe, ids, snapshot.issues)
  const images = probe.locator(pictures)
  expect(await readArtwork(images)).toEqual(originals)
  const svgBoxes = await boxes(images)
  await replaceArtwork(images, sources)
  await settle(probe)
  expect(await readArtwork(images)).toEqual(replacements)
  expect(await boxes(images)).toEqual(svgBoxes)
  expect(await columns(probe)).toEqual(golden.keppar.columns)
  const expected = await labels(probe.locator(badgeSelector))
  expect(expected.map(({ text }) => text)).toEqual(ids)
  const checking = pixels(await probe.screenshot({ animations: parity.screenshot.animations }))
  const reference = await scrollGeometry(probe)
  console.log("reference scrollbar", JSON.stringify(reference))
  expect(reference).toMatchObject({
    scrollHeight: golden.keppar.scrollbar.scrollHeight, clientHeight: golden.keppar.scrollbar.clientHeight,
    scrollTop: golden.keppar.scrollbar.scrollTop, overflowY: "scroll", flagged: true,
    track: { height: golden.keppar.scrollbar.trackHeight }, thumb: { height: golden.keppar.scrollbar.thumbHeight },
  })

  // Negative controls: each assertion above and below rejects a constructed fault.
  const outside = { x: 1000, y: 1000 }
  expect(differences(checking, flipped(checking, outside.x, outside.y), masks)).toBe(1)
  expect(differences(checking, flipped(checking, golden.footerButton.x + 1, golden.footerButton.y + 1), masks)).toBe(0)
  const shot = () => probe.screenshot({ animations: parity.screenshot.animations }).then(pixels)
  const badge = probe.locator(badgeSelector)
  await badge.evaluate((element) => { element.textContent = "s-w28" })
  const wrongId = await labels(badge)
  expect(compareLabels(expected, wrongId).map(({ index }) => index)).toEqual([0])
  expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await badge.evaluate((element, id) => { element.textContent = id }, ids[0] ?? "")
  await badge.evaluate((element) => { if (element instanceof HTMLElement) { element.style.position = "relative"; element.style.top = "1px" } })
  expect(compareLabels(expected, await labels(badge)).map(({ index }) => index)).toEqual([0])
  await badge.evaluate((element) => { if (element instanceof HTMLElement) { element.style.position = ""; element.style.top = "" } })
  const title = probe.locator('[data-sidebar="menu-button"] > span', { hasText: snapshot.issues[0]?.key ?? "" }).first()
  const key = await title.textContent()
  await title.evaluate((element, text) => { element.textContent = text }, `${snapshot.issues[0]?.key ?? ""} ${snapshot.issues[0]?.title ?? ""}`)
  expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await title.evaluate((element, text) => { element.textContent = text }, key ?? "")
  const thumb = probe.locator('[data-slot="scroll-area-thumb"]').first()
  await thumb.evaluate((element) => { element.parentElement?.style.setProperty("--scroll-area-thumb-height", "300px") })
  expect((await scrollGeometry(probe)).thumb?.height).not.toBe(golden.keppar.scrollbar.thumbHeight)
  expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await thumb.evaluate((element) => { element.parentElement?.style.removeProperty("--scroll-area-thumb-height") })
  await replaceArtwork(images, sources.toReversed())
  expect(await readArtwork(images)).not.toEqual(replacements)
  expect(differences(checking, await shot(), masks)).toBeGreaterThan(0)
  await replaceArtwork(images, sources)
  await images.first().evaluate((element) => { element.remove() })
  expect(await readArtwork(images)).not.toEqual(replacements)
  await probe.close()

  // The product, opened as a user does, after the real upload and media serving.
  const saved = await seedViewers(deskUrl, uploads, snapshot.submissions)
  const id = saved.get(scene.sample)
  if (!id) throw new Error("No saved ID for r-price")
  await openProduct(page, deskUrl, id)
  await expect(selectedWidth(page)).toHaveText(`${String(scene.width)} px`)
  expect(await rendered(page, () => columns(page), sameValue(golden.keppar.columns))).toEqual(golden.keppar.columns)
  await settle(page)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  expect(await readArtwork(page.locator(pictures))).toEqual(replacements)
  const actual = pixels(await capture(page, "ordinary-viewers", "result", scene.filename))
  const product = await labels(page.locator(badgeSelector))
  expect(product.map(({ text }) => text)).toEqual(ids)
  expect(compareLabels(expected, product)).toEqual([])
  expect(await footer(page, notification)).toEqual(css(golden.footerButton))
  const track = await scrollGeometry(page)
  console.log("product scrollbar", JSON.stringify(track))
  const raw = differences(original, actual, [])
  const unexplained = differences(checking, actual, masks)
  const scrollbarBox = reference.track
  const beyondTrack = differences(checking, actual, [
    ...masks,
    ...(scrollbarBox ? [{ x: Math.floor(scrollbarBox.x * scale), y: Math.floor(scrollbarBox.y * scale),
      width: Math.ceil(scrollbarBox.width * scale) + 1, height: Math.ceil(scrollbarBox.height * scale) }] : []),
  ])
  console.log("keppar.png", JSON.stringify({ raw, unexplained, outsideTrack: beyondTrack, reflow: differences(original, checking, []) }))
  expect.soft(track, "scrollbar geometry of the product").toEqual(reference)
  expect.soft(unexplained, "different pixels outside the footer button").toBe(0)
}
