import { sessionLabels } from "../../../goldens/review-flows/labels.ts"
import { checkLabels, rejectChangedLabel } from "../shared/labels.ts"
import { rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows, scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { basename } from "node:path"
import { expect, type Locator, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import * as fixture from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/image-modes"
import * as viewers from "../../../goldens/review-flows/ordinary-viewers/viewers.ts"
import * as golden from "../../../goldens/review-flows/ordinary-viewers/image-modes.ts"
import { modeObservations, modeScrollbars } from "../../../goldens/review-flows/ordinary-viewers/prototype.ts"
import { readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { prototypeUploads } from "@easter-review-desk/test-fixtures/browser/server-restart/prototype"
import { seedReviews } from "@easter-review-desk/test-fixtures/browser/review-flows/shared/seed"
import { pixels, type Raster } from "../shared/compare.ts"
import { badgeSelector, boxes, footer, openProduct, readArtwork, selectedWidth, settle } from "./scenes.ts"
import { replaceArtwork } from "../shared/artwork.ts"

interface Fixtures {
  readonly page: Page
  readonly deskUrl: string
}

type Box = { x: number; y: number; width: number; height: number }
type Rgb = readonly [number, number, number]

const notification = "Értesítések engedélyezése"
const css = (box: Box) => ({ x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale })
const flipped = (raster: Raster, x: number, y: number): Raster => {
  const data = Uint32Array.from(raster.data)
  data[y * raster.width + x] = (data[y * raster.width + x] ?? 0) ^ 1
  return { ...raster, data }
}
const alts = (names: readonly string[]) => names.map((name) => `img[alt="${name}"]`).join(", ")
const png = (bytes: Uint8Array): { width: number; height: number } => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

/** The scrollbar of the viewer: the nearest scroll viewport above the pictures that has something to scroll. */
function scrollbar(page: Page, pictures: string) {
  return page.locator(pictures).first().evaluate((image) => {
    const rect = (element: Element | null | undefined) => {
      if (!element) return null
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    for (let node = image.parentElement; node; node = node.parentElement) {
      if (node.getAttribute("data-slot") !== "scroll-area-viewport" || node.scrollHeight <= node.clientHeight) continue
      const root = node.closest('[data-slot="scroll-area"]')
      const { scrollHeight, clientHeight, scrollTop } = node
      return {
        scrollHeight, clientHeight, scrollTop,
        track: rect(root?.querySelector('[data-slot="scroll-area-scrollbar"]')),
        thumb: rect(root?.querySelector('[data-slot="scroll-area-thumb"]')),
      }
    }
    throw new Error("No scrolling viewport above the pictures")
  })
}

type Scrollbar = Awaited<ReturnType<typeof scrollbar>>

/** A thumb is as long as the visible share of the content, inside the one pixel padding of the track. */
export function thumbProblems({ track, thumb, clientHeight, scrollHeight }: Scrollbar) {
  if (!track || !thumb) return ["no scrollbar"]
  const expected = ((track.height - 2) * clientHeight) / scrollHeight
  return Math.abs(thumb.height - expected) < flows.thumbTolerance ? [] : [`thumb ${String(thumb.height)}, content says ${String(expected)}`]
}

async function press(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true })
  await button.click()
  await expect(button).toHaveAttribute("aria-pressed", "true")
}

export function draftProblems(actual: Record<string, string>, expected: Record<string, string>) {
  return Object.entries(expected).flatMap(([key, value]) => (actual[key] === value ? [] : [{ key, expected: value, actual: actual[key] }]))
}

async function draw(page: Page, label: string, pen: NonNullable<fixture.ModeScene["draw"]>) {
  await press(page, "Jelölés rajzolása")
  const image = page.locator(`img[alt="${label}"]`)
  await image.evaluate((element) => { element.scrollIntoView({ block: "center" }) })
  const bounds = await image.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return { x, y, width, height }
  })
  await page.mouse.move(bounds.x + pen.from.x * bounds.width, bounds.y + pen.from.y * bounds.height)
  await page.mouse.down()
  await page.mouse.move(bounds.x + pen.to.x * bounds.width, bounds.y + pen.to.y * bounds.height, { steps: flows.steps.image })
  await page.mouse.up()
  const frame = page.locator("[data-mark-draft]")
  await expect(frame).toHaveCount(1)
  const actual = await frame.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("Expected the draft frame")
    const { left, top, width, height } = element.style
    return { left, top, width, height }
  })
  await press(page, pen.color)
  await page.getByLabel("Mit látsz itt?").fill(pen.note)
  await expect(page.getByRole("group", { name: "A jelölés színe" }).locator("[data-pressed]")).toHaveCount(1)
  await expect(page.getByRole("button", { name: pen.color, exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByLabel("Mit látsz itt?")).toHaveValue(pen.note)
  await expect(page.getByRole("button", { name: "Mentés", exact: true })).toBeEnabled()
  await expect(page.getByRole("button", { name: "Mégse", exact: true })).toBeVisible()
  expect(draftProblems(actual, golden.draft)).toEqual([])
  return actual
}

async function perform(page: Page, scene: fixture.ModeScene, drawn: string) {
  if (scene.width) await press(page, `${String(scene.width)} px`)
  for (const view of scene.views) await press(page, view)
  const drawing = scene.draw ? await draw(page, drawn, scene.draw) : undefined
  // The parked pointer would keep a hover tooltip open in one capture and not in the other.
  const size = page.viewportSize()
  await page.mouse.move((size?.width ?? 1) - 1, (size?.height ?? 1) - 1)
  await expect(page.getByRole("tooltip")).toHaveCount(0)
  return drawing
}


async function prepare(scene: fixture.ModeScene) {
  const snapshot = await samples()
  const review = snapshot.reviews.find(({ id }) => id === scene.sample)
  if (!review || !("sides" in review)) throw new Error(`Missing ${scene.sample} sample`)
  const uploads = await viewerUploads(snapshot.reviews)
  const upload = uploads.find((item) => item.review.id === scene.sample)
  if (!upload) throw new Error(`Missing ${scene.sample} upload`)
  const width = scene.width ?? fixture.kinds.find(({ sample }) => sample === scene.sample)?.width
  const art = review.sides.map((side) => {
    const source = basename(side.shots.find((shot) => shot.width === width)?.src ?? "")
    const asset = upload.files.find((item) => item.name === basename(source, ".svg") + ".png")
    if (!asset) throw new Error(`Missing artwork ${source}`)
    return {
      alt: side.label, source, bytes: asset.bytes,
      replacement: { ...png(asset.bytes), data: Buffer.from(asset.bytes).toString("base64") },
    }
  })
  return { snapshot, review, uploads, art }
}

type Prepared = Awaited<ReturnType<typeof prepare>>

/** Runs after the product capture, with the product page, its raster and the loaded pictures. */
type Measure = (context: { page: Page; actual: Raster; images: Locator; prepared: Prepared; deskUrl: string; id: string }) => Promise<void>

export async function compareScene({ page, deskUrl }: Fixtures, scene: fixture.ModeScene, measure?: Measure) {
  const prepared = await prepare(scene)
  const { snapshot, review, uploads, art } = prepared
  const names = review.sides.map((side) => side.label)
  const drawn = names[1] ?? ""
  const pictures = alts(names)
  const id = review.sessionId
  const viewport = scene.viewport ?? queue.viewport
  await page.setViewportSize(viewport)
  const reference = Object.entries(modeScrollbars).find(([name]) => name === scene.filename)?.[1]
  if (!reference) throw new Error(`No frozen scrollbar for ${scene.filename}`)
  expect(thumbProblems(reference)).toEqual([])
  expect(thumbProblems({ ...reference, thumb: { ...reference.thumb, height: 1 } })).not.toEqual([])

  // The product, opened as a user does, after the real upload and media serving.
  const saved = await seedViewers(deskUrl, uploads, snapshot.submissions)
  const productId = saved.get(scene.sample)
  if (!productId) throw new Error(`No saved ID for ${scene.sample}`)
  await openProduct(page, deskUrl, productId)
  await settle(page)
  const drawing = await perform(page, scene, drawn)
  await settle(page)
  if (drawing) {
    expect(draftProblems({ ...drawing, left: "11%" }, golden.draft)).not.toEqual([])
    expect(draftProblems({ ...drawing, height: "9%" }, golden.draft)).not.toEqual([])
  }
  const { prototypePictureTop, pictureTop, thumbHeight } = golden.mobileSheet
  const expected = scene.filename === fixture.mobil.filename
    ? {
      ...reference,
      scrollHeight: reference.scrollHeight - prototypePictureTop + pictureTop,
      thumb: { ...reference.thumb, height: thumbHeight },
    }
    : reference
  if (scene.filename === fixture.mobil.filename) {
    expect(thumbProblems({ ...expected, thumb: reference.thumb })).not.toEqual([])
  }
  expect.soft(await rendered(page, () => scrollbar(page, pictures).then(({ thumb }) => thumb?.height),
    matches(expected.thumb.height)), "the thumb of the product settles on the reference size without a scroll").toBe(expected.thumb.height)
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const productImages = page.locator(pictures)
  expect(await readArtwork(productImages)).toEqual(art.map(({ replacement }) => replacement))
  const png = await page.screenshot({ animations: flows.screenshot.animations })
  const actual = pixels(png)
  expect([actual.width, actual.height]).toEqual([viewport.width * scale, viewport.height * scale])
  await expect(page.locator(badgeSelector)).toHaveText([id], { useInnerText: true })
  await checkLabels(page.locator(badgeSelector), sessionLabels, scene.filename)
  await rejectChangedLabel(page.locator(badgeSelector))
  if (!scene.viewport) expect(await footer(page, notification)).toEqual(css(viewers.footerButton))
  const track = await scrollbar(page, pictures)
  expect.soft(thumbProblems(track), "the product thumb follows its own content").toEqual([])
  expect.soft(track, "scrollbar geometry of the product").toEqual(expected)
  await measure?.({ page, actual, images: productImages, prepared, deskUrl, id: productId })

  // Negative control: the artwork check rejects the same picture on both sides.
  const first = art[0]
  if (!first) throw new Error("Missing artwork")
  await replaceArtwork(productImages, art.map(() => "data:image/png;base64," + first.replacement.data))
  expect(await readArtwork(productImages)).not.toEqual(art.map(({ replacement }) => replacement))
}

// ---- Semantic measurements, each a pure function over rasters and observations ----

const rgb = (value: number): Rgb => [value & 255, (value >> 8) & 255, (value >> 16) & 255]
const sameRgb = (a: Rgb, b: Rgb) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
const gap = (a: Rgb, b: Rgb) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

interface Probe {
  readonly x: number
  readonly y: number
  readonly a: Rgb
  readonly b: Rgb
  /** The 3 by 3 neighbourhood is one colour, so a 2x resampling cannot blur the sampled pixel. */
  readonly flatA: boolean
  readonly flatB: boolean
}

/** Source pixels whose two pictures agree (both flat) or differ strongly (at least one flat). */
export function probes(a: Raster, b: Raster, count: number, shown: (probe: { x: number; y: number }) => boolean, both: boolean) {
  const flat = (r: Raster, x: number, y: number) => {
    const centre = r.data[y * r.width + x]
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (r.data[(y + dy) * r.width + x + dx] !== centre) return false
    return true
  }
  const found: { same: Probe[]; changed: Probe[] } = { same: [], changed: [] }
  for (let y = 3; y < Math.min(a.height, b.height) - 3; y += 3) {
    for (let x = 3; x < a.width - 3; x += 3) {
      if (!shown({ x, y })) continue
      const probe = {
        x, y, a: rgb(a.data[y * a.width + x] ?? 0), b: rgb(b.data[y * b.width + x] ?? 0),
        flatA: flat(a, x, y), flatB: flat(b, x, y),
      }
      if (sameRgb(probe.a, probe.b)) {
        if (probe.flatA && probe.flatB) found.same.push(probe)
      } else if (gap(probe.a, probe.b) >= flows.changedRgbDistance && (both ? probe.flatA && probe.flatB : probe.flatA || probe.flatB)) found.changed.push(probe)
    }
  }
  const spread = (list: Probe[]) => list.filter((_, index) => index % Math.max(1, Math.floor(list.length / count)) === 0).slice(0, count)
  return { same: spread(found.same), changed: spread(found.changed) }
}

const device = (box: Box, source: Raster, probe: { x: number; y: number }) => ({
  x: Math.floor((box.x + ((probe.x + 0.5) * box.width) / source.width) * scale),
  y: Math.floor((box.y + ((probe.y + 0.5) * box.height) / source.height) * scale),
})
/** The part of the picture the scroll viewport shows: points outside it are not on the screen, with a margin for the edges. */
export async function visible(images: Locator, box: Box, source: Raster) {
  const clip = await images.first().evaluate((image) => {
    for (let node = image.parentElement; node; node = node.parentElement) {
      if (node.getAttribute("data-slot") !== "scroll-area-viewport" || node.scrollHeight <= node.clientHeight) continue
      const { x, y, width, height } = node.getBoundingClientRect()
      return { x, y, width, height }
    }
    throw new Error("No scrolling viewport above the pictures")
  })
  return (probe: { x: number; y: number }) => {
    const { x, y } = device(box, source, probe)
    return x > clip.x * scale + 8 && x < (clip.x + clip.width) * scale - 24 && y > clip.y * scale + 8 && y < (clip.y + clip.height) * scale - 8
  }
}

const at = (shot: Raster, x: number, y: number) => rgb(shot.data[y * shot.width + x] ?? 0)

/** Left of the divider the first picture shows, right of it the second. Points near the divider and its handle are skipped. */
export function sliderProblems(shot: Raster, first: Raster, box: Box, percent: number, points: readonly Probe[]) {
  const edge = (box.x + (box.width * percent) / 100) * scale
  const problems: { x: number; y: number; expected: Rgb; actual: Rgb }[] = []
  const sides = { left: 0, right: 0 }
  for (const probe of points) {
    const { x, y } = device(box, first, probe)
    if (Math.abs(x - edge) < flows.dividerDistance) continue
    const left = x < edge
    if (!(left ? probe.flatA : probe.flatB)) continue
    sides[left ? "left" : "right"]++
    const expected = left ? probe.a : probe.b
    const actual = at(shot, x, y)
    if (!sameRgb(expected, actual)) problems.push({ x, y, expected, actual })
  }
  return { problems, ...sides }
}

/** Matching source pixels are black, changed ones carry the absolute channel difference. */
export function differenceProblems(shot: Raster, first: Raster, box: Box, probes_: ReturnType<typeof probes>) {
  const problems: { x: number; y: number; expected: Rgb; actual: Rgb }[] = []
  for (const probe of [...probes_.same, ...probes_.changed]) {
    if (!probe.flatA || !probe.flatB) continue
    const { x, y } = device(box, first, probe)
    const expected: Rgb = [Math.abs(probe.a[0] - probe.b[0]), Math.abs(probe.a[1] - probe.b[1]), Math.abs(probe.a[2] - probe.b[2])]
    const actual = at(shot, x, y)
    if (!sameRgb(expected, actual)) problems.push({ x, y, expected, actual })
  }
  const both = (list: readonly Probe[]) => list.filter(({ flatA, flatB }) => flatA && flatB).length
  return { problems, same: both(probes_.same), changed: both(probes_.changed) }
}

const decode = (bytes: Uint8Array) => pixels(Buffer.from(bytes))

export async function sliderChecks({ page, images, prepared }: Parameters<Measure>[0]) {
  const [a, b] = prepared.art
  if (!a || !b) throw new Error("Expected two pictures")
  const [first, second] = [decode(a.bytes), decode(b.bytes)]
  expect([first.width, first.height]).toEqual([second.width, second.height])
  const [box] = await boxes(images)
  if (!box) throw new Error("No picture box")
  const points = probes(first, second, 60, await visible(images, box, first), false).changed
  const slider = page.getByRole("slider", { name: `${a.alt} és ${b.alt} összehasonlítása` })
  await expect(slider).toHaveAttribute("aria-valuenow", String(golden.slider.midpoint))
  const middle = sliderProblems(pixels(await page.screenshot({ animations: flows.screenshot.animations })), first, box, golden.slider.midpoint, points)
  expect(middle.problems).toEqual([])
  expect(Math.min(middle.left, middle.right)).toBeGreaterThanOrEqual(flows.sliderHits)

  // The divider moves with the pointer: the expected value follows from the float32 pointer position.
  const root = await slider.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return { x, y, width, height }
  })
  const target = Math.fround(root.x + (root.width * golden.slider.moved) / 100)
  const row = root.y + 200
  await page.mouse.move(root.x + root.width / 2, row)
  await page.mouse.down()
  await page.mouse.move(target, row, { steps: flows.steps.image })
  await page.mouse.up()
  const value = Number(await slider.getAttribute("aria-valuenow"))
  expect(value).toBe(((target - root.x) / root.width) * 100)
  const moved = sliderProblems(pixels(await page.screenshot({ animations: flows.screenshot.animations })), first, box, value, points)
  expect(moved.problems).toEqual([])
  expect(Math.min(moved.left, moved.right)).toBeGreaterThanOrEqual(flows.sliderHits)

  // Negative controls: a divider claimed at the far end, swapped sources and one altered pixel are all reported.
  const shot = pixels(await page.screenshot({ animations: flows.screenshot.animations }))
  expect(sliderProblems(shot, first, box, 100, points).problems).not.toEqual([])
  const swapped = points.map((probe) => ({ ...probe, a: probe.b, b: probe.a }))
  expect(sliderProblems(shot, first, box, value, swapped).problems).not.toEqual([])
  const edge = (box.x + (box.width * value) / 100) * scale
  const far = points.find((probe) => {
    const x = device(box, first, probe).x
    return Math.abs(x - edge) >= flows.dividerDistance && (x < edge ? probe.flatA : probe.flatB)
  })
  if (!far) throw new Error("No probe away from the divider")
  const place = device(box, first, far)
  expect(sliderProblems(flipped(shot, place.x, place.y), first, box, value, [far]).problems).not.toEqual([])
}

export async function differenceChecks({ actual, images, prepared }: Parameters<Measure>[0]) {
  const [a, b] = prepared.art
  if (!a || !b) throw new Error("Expected two pictures")
  const [first, second] = [decode(a.bytes), decode(b.bytes)]
  expect([first.width, first.height]).toEqual([second.width, second.height])
  const [box] = await boxes(images)
  if (!box) throw new Error("No picture box")
  const shown = await visible(images, box, first)
  const points = probes(first, second, 12, shown, true)
  const result = differenceProblems(actual, first, box, points)
  expect(result.problems).toEqual([])
  expect(Math.min(result.same, result.changed)).toBeGreaterThanOrEqual(flows.differenceHits)

  // Negative controls: the same picture on both sides, a mismatched sample and one altered pixel are reported.
  expect(differenceProblems(actual, first, box, probes(first, first, 12, shown, true)).changed).toBe(0)
  expect(differenceProblems(actual, first, box, { same: [], changed: points.changed.map((probe) => ({ ...probe, b: probe.a })) }).problems).not.toEqual([])
  const place = device(box, first, points.changed[0] ?? { x: 0, y: 0 })
  expect(differenceProblems(flipped(actual, place.x, place.y), first, box, { same: [], changed: points.changed.slice(0, 1) }).problems).not.toEqual([])
}

interface WidthWarning {
  readonly alerts: readonly string[]
  readonly alertBottom: number
  readonly imageTop: number
  readonly declared: number | undefined
  readonly measured: number | undefined
  readonly uploaded: number
}

export function warningProblems(seen: WidthWarning, want: { declared: number; measured: number; label: string }) {
  const problems: string[] = []
  if (seen.declared !== want.declared) problems.push(`declared ${String(seen.declared)}`)
  if (seen.measured !== want.measured) problems.push(`measured ${String(seen.measured)}`)
  if (seen.uploaded !== want.measured) problems.push(`uploaded ${String(seen.uploaded)}`)
  const text = `${want.label}: Jelölt szélesség: ${String(want.declared)}, mért szélesség: ${String(want.measured)}`
  const expected = want.declared === want.measured ? [] : [`Szélesség eltér\n${text}`]
  if (JSON.stringify(seen.alerts) !== JSON.stringify(expected)) problems.push(`alerts ${JSON.stringify(seen.alerts)}`)
  if (expected.length > 0 && seen.alertBottom > seen.imageTop) problems.push("warning not above the image")
  return problems
}

async function observeWarning(page: Page, deskUrl: string, id: string, label: string, uploaded: Uint8Array): Promise<WidthWarning> {
  const review = (await readDeskReviews(deskUrl)).find((item) => item.id === id)
  if (!review || !("sides" in review)) throw new Error("Missing saved review")
  const shot = review.sides.find((side) => side.label === label)?.shots.find((item) => item.width === fixture.mismatch.declared)
  const alert = page.getByRole("alert")
  const bottom = (await alert.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().bottom)))[0] ?? 0
  const image = await page.locator(`img[alt="${label}"]`).evaluate((node) => node.getBoundingClientRect().top)
  return {
    alerts: await alert.allInnerTexts(), alertBottom: bottom, imageTop: image,
    declared: shot?.width, measured: shot?.measuredWidth, uploaded: png(uploaded).width,
  }
}

export async function warningChecks({ page, prepared, deskUrl, id }: Parameters<Measure>[0]) {
  const want = { declared: fixture.mismatch.declared, measured: fixture.mismatch.measured, label: fixture.mismatch.label }
  const art = prepared.art.find(({ alt }) => alt === want.label)
  if (!art) throw new Error("Missing mismatch sample")
  const seen = await observeWarning(page, deskUrl, id, want.label, art.bytes)
  expect(warningProblems(seen, want)).toEqual([])

  // Negative controls: faulty observations are reported.
  expect(warningProblems({ ...seen, measured: want.declared }, want)).not.toEqual([])
  expect(warningProblems({ ...seen, alerts: [] }, want)).not.toEqual([])
  expect(warningProblems({ ...seen, alertBottom: seen.imageTop + 1 }, want)).not.toEqual([])
  expect(warningProblems({ ...seen, uploaded: want.declared }, want)).not.toEqual([])

  // The equal-width control: the same picture uploaded 390 pixels wide, as declared, raises no warning.
  const control = (await prototypeUploads()).find((item) => item.prototypeId === fixture.mismatch.sample)
  const original = prepared.review
  if (!control) throw new Error("Missing control upload")
  const ids = await seedReviews(deskUrl, [{ review: original, meta: control.meta, files: control.files }])
  const equalId = ids.get(original.id)
  const bytes = control.files.find((item) => item.name === fixture.equalWidth.file)?.bytes
  if (!equalId || !bytes) throw new Error("Control review not saved")
  await openProduct(page, deskUrl, equalId)
  await settle(page)
  await press(page, `${String(want.declared)} px`)
  await settle(page)
  const equal = await observeWarning(page, deskUrl, equalId, want.label, bytes)
  expect(equal.alerts).toEqual([])
  expect(equal.measured).toBe(fixture.equalWidth.measured)
  expect(warningProblems(equal, { ...want, measured: fixture.equalWidth.measured })).toEqual([])
  expect(warningProblems(equal, want)).not.toEqual([])
}

interface PhoneLayout {
  readonly pictures: readonly Box[]
  readonly toolbar: readonly Box[]
  readonly navigation: Box
  readonly title: Box
  readonly panel: Box
  readonly footer: boolean
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

export function phoneProblems({ pictures, toolbar, title, navigation, panel, footer }: PhoneLayout) {
  const [first, second] = pictures
  const problems: string[] = []
  if (!first || !second || pictures.length !== 2) return ["expected two pictures"]
  if (first.y !== second.y || second.x < first.x + first.width) problems.push("pictures not side by side")
  if (new Set(toolbar.map(({ y }) => Math.round(y))).size < 2) problems.push("toolbar not wrapped")
  if (navigation.y < title.y + title.height) problems.push("header not wrapped")
  const crowd = [title, navigation, ...toolbar]
  if (crowd.some((a, i) => crowd.some((b, j) => i < j && overlap(a, b)))) problems.push("overlapping controls")
  if (panel.y < Math.max(...pictures.map(({ y, height }) => y + height))) problems.push("panel not under the pictures")
  if (footer) problems.push("footer buttons visible")
  return problems
}

export async function mobileChecks({ page, images, prepared }: Parameters<Measure>[0]) {
  const box = (locator: Locator) => locator.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  })
  const toolbar = page.getByTestId("image-toolbar")
  await expect(toolbar.getByRole("button", { name: /Képbeállítások/ })).toBeVisible()
  expect((await box(toolbar)).height).toBe(golden.mobileSheet.toolbarHeight)
  expect(await toolbar.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  const layout: PhoneLayout = {
    pictures: await boxes(images),
    toolbar: await boxes(toolbar.locator("button, label")),
    navigation: await box(page.getByRole("navigation", { name: "Várakozók közötti navigáció" })),
    title: await box(page.getByRole("heading", { name: prepared.review.title })),
    panel: await box(page.getByRole("tab", { name: "Döntés", exact: true })),
    footer: await page.getByRole("button", { name: notification }).isVisible(),
  }
  expect(phoneProblems(layout)).toEqual([])
  for (const picture of layout.pictures) expect(picture.y).toBe(golden.mobileSheet.pictureTop)
  expect(page.viewportSize()).toEqual(fixture.mobil.viewport)

  // Negative controls: constructed faults are reported.
  const [first, second] = layout.pictures
  if (!first || !second) throw new Error("Expected two pictures")
  expect(phoneProblems({ ...layout, navigation: { ...layout.navigation, y: layout.title.y } })).toContain("header not wrapped")
  expect(phoneProblems({ ...layout, pictures: [first, { ...second, y: second.y + 1 }] })).not.toEqual([])
  expect(phoneProblems({ ...layout, toolbar: layout.toolbar.map((item) => ({ ...item, y: 0 })) })).not.toEqual([])
  expect(phoneProblems({ ...layout, toolbar: [{ ...layout.title }, ...layout.toolbar] })).not.toEqual([])
  expect(phoneProblems({ ...layout, panel: { ...layout.panel, y: 0 } })).not.toEqual([])
  expect(phoneProblems({ ...layout, footer: true })).not.toEqual([])
}

export const huzoScene = (fx: Fixtures) => compareScene(fx, fixture.huzo, sliderChecks)
export const kulonbsegScene = (fx: Fixtures) => compareScene(fx, fixture.kulonbseg, differenceChecks)
export const figyelmeztetesScene = (fx: Fixtures) => compareScene(fx, fixture.figyelmeztetes, warningChecks)
export const mobilScene = (fx: Fixtures) => compareScene(fx, fixture.mobil, mobileChecks)
export const szinScene = (fx: Fixtures) => compareScene(fx, fixture.szin)

// ---- The modes and sizes of the four image kinds ----

interface Mode {
  readonly pressed: readonly string[]
  readonly boxes: readonly Box[]
  readonly sliders: readonly string[]
  readonly difference: boolean
}

interface Observation {
  readonly views: readonly string[] | null
  readonly sizes: readonly string[]
  readonly size: Readonly<Record<string, readonly Box[]>>
  readonly view: Readonly<Record<string, Mode>>
}

async function observe(page: Page, names: readonly string[]): Promise<Observation> {
  const pictures = page.locator(alts(names))
  const group = (name: string) => page.getByRole("group", { name, exact: true })
  const views = (await group("Nézet").count()) === 0 ? null : await group("Nézet").getByRole("button").allInnerTexts()
  const sizes = await group("Méret").getByRole("button").allInnerTexts()
  const size: Record<string, readonly Box[]> = {}
  for (const name of sizes) {
    await press(page, name)
    size[name] = await boxes(pictures)
  }
  await press(page, fixture.sizes[0])
  const view: Record<string, Mode> = {}
  for (const name of views ?? []) {
    await press(page, name)
    view[name] = {
      pressed: await group("Nézet").getByRole("button").evaluateAll((nodes) => nodes.filter((node) => node.getAttribute("aria-pressed") === "true").map((node) => node.textContent)),
      boxes: await boxes(pictures),
      sliders: await page.getByRole("slider").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? node.closest("[aria-label]")?.getAttribute("aria-label") ?? "")),
      difference: (await page.getByText("A fekete rész egyezik, a világos eltér.").count()) > 0,
    }
  }
  return { views, sizes, size, view }
}

export function modeProblems(seen: Observation, kind: { readonly labels: readonly string[]; readonly width: number }) {
  const problems: string[] = []
  const paired = kind.labels.length === 2
  if (paired && JSON.stringify(seen.views) !== JSON.stringify(fixture.views)) problems.push(`views ${JSON.stringify(seen.views)}`)
  if (!paired && seen.views !== null) problems.push("pair-only view controls on a single image")
  if (JSON.stringify(seen.sizes) !== JSON.stringify(fixture.sizes)) problems.push(`sizes ${JSON.stringify(seen.sizes)}`)
  const [fit, full, double] = fixture.sizes.map((name) => seen.size[name]?.[0])
  if (!fit || fit.width > kind.width) problems.push("fit wider than the picture")
  if (full?.width !== kind.width) problems.push("100% is not the picture width")
  if (double?.width !== kind.width * 2) problems.push("200% is not twice the picture width")
  if (!paired) return problems
  const [side, stack, slider, fade, difference] = fixture.views.map((name) => seen.view[name])
  const [a, b] = side?.boxes ?? []
  if (!a || !b || a.y !== b.y || b.x <= a.x + a.width) problems.push("Egymás mellett is not side by side")
  const [c, d] = stack?.boxes ?? []
  if (!c || !d || c.x !== d.x || d.y < c.y + c.height) problems.push("Egymás alatt is not stacked")
  const overlaid = (mode: Mode | undefined) => {
    const [e, f] = mode?.boxes ?? []
    return e !== undefined && f !== undefined && e.x === f.x && e.y === f.y && e.width === f.width
  }
  const name = `${kind.labels[0] ?? ""} és ${kind.labels[1] ?? ""} összehasonlítása`
  if (!overlaid(slider) || !slider?.sliders.includes(name)) problems.push("Húzó has no divider over both pictures")
  if (!overlaid(fade) || fade?.sliders.length === 0) problems.push("Áttűnés has no fade slider")
  if (!overlaid(difference) || !difference?.difference) problems.push("Különbség has no difference note")
  for (const [mode, label] of [[side, fixture.views[0]], [stack, fixture.views[1]], [slider, fixture.views[2]], [fade, fixture.views[3]], [difference, fixture.views[4]]] as const) {
    if (!mode?.pressed.includes(label)) problems.push(`${label} not pressed`)
  }
  return problems
}

export async function modes({ page, deskUrl }: Pick<Fixtures, "page" | "deskUrl">) {
  const snapshot = await samples()
  const saved = await seedViewers(deskUrl, await viewerUploads(snapshot.reviews), snapshot.submissions)
  const reference: readonly Observation[] = modeObservations
  const product: Observation[] = []
  for (const kind of fixture.kinds) {
    await openProduct(page, deskUrl, saved.get(kind.sample) ?? "")
    await settle(page)
    await expect(selectedWidth(page)).toHaveText(`${String(kind.width)} px`)
    product.push(await observe(page, kind.labels))
  }
  fixture.kinds.forEach((kind, index) => {
    const seen = product[index]
    if (!seen) throw new Error(`Missing observation for ${kind.kind}`)
    expect(seen, kind.kind).toEqual(reference[index])
    expect(modeProblems(seen, kind), kind.kind).toEqual([])
  })

  // Negative controls: constructed faults are reported.
  const [price, , , menu] = product
  if (!price || !menu) throw new Error("Missing observation")
  const [paired, , , single] = fixture.kinds
  const stacked = price.view["Egymás alatt"]
  const dragged = price.view["Húzó"]
  const differing = price.view["Különbség"]
  if (!stacked || !dragged || !differing) throw new Error("Missing view observation")
  expect(modeProblems({ ...price, views: null }, paired)).not.toEqual([])
  expect(modeProblems({ ...menu, views: fixture.views }, single)).not.toEqual([])
  expect(modeProblems({ ...price, view: { ...price.view, "Egymás mellett": stacked } }, paired)).not.toEqual([])
  expect(modeProblems({ ...price, view: { ...price.view, "Húzó": { ...dragged, sliders: [] } } }, paired)).not.toEqual([])
  expect(modeProblems({ ...price, view: { ...price.view, "Különbség": { ...differing, difference: false } } }, paired)).not.toEqual([])
  expect(modeProblems({ ...price, size: { ...price.size, "200%": price.size["100%"] ?? [] } }, paired)).not.toEqual([])
  expect(modeProblems({ ...price, sizes: ["Illesztés", "100%"] }, paired)).not.toEqual([])
}
