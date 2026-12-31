import { sessionLabels } from "../../../goldens/review-flows/labels.ts"
import { checkLabels, rejectChangedLabel } from "../shared/labels.ts"
import { flows, scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { basename } from "node:path"
import { expect, type Locator, type Page } from "@playwright/test"
import { carousel, type VariantScene } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/variants"
import { seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import * as viewers from "../../../goldens/review-flows/ordinary-viewers/viewers.ts"
import * as golden from "../../../goldens/review-flows/ordinary-viewers/variants.ts"
import { badgeSelector, openProduct, readArtwork, settle, settleEnlargement } from "./scenes.ts"
import { replaceArtwork } from "../shared/artwork.ts"

const notification = "Értesítések engedélyezése"
const css = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale,
})
const png = (source: string) => basename(source, ".svg") + ".png"

interface Fixtures {
  readonly page: Page
  readonly deskUrl: string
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
export async function act(
  page: Page, scene: VariantScene,
  labels = { zoom: "{{label}} nagyítása", draw: "Jelölés rajzolása" },
): Promise<Drag | undefined> {
  if (!scene.enlarge) return undefined
  await page.getByRole("button", { name: labels.zoom.replace("{{label}}", scene.enlarge) }).click()
  const dialog = page.getByRole("dialog", { name: scene.enlarge })
  await expect(dialog).toBeVisible()
  // The dialog zooms in, so the measured boxes and the drag points wait for the finite animations to end.
  await settleEnlargement(page)
  await expect(dialog).toBeVisible()
  if (scene.draw === undefined) return undefined
  await dialog.getByRole("button", { name: labels.draw }).click()
  const box = await dialog.locator("img").boundingBox()
  if (!box) throw new Error("Missing variant picture")
  const [from, to] = [scene.draw.from, scene.draw.to].map(([x, y]) => [box.x + x * box.width, box.y + y * box.height] as const)
  if (!from || !to) throw new Error("Missing drag points")
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: flows.steps.variant })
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

export async function variantScene({ page, deskUrl }: Fixtures, scene: VariantScene) {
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
  const replacements = scene.sources.map((source) => ({ ...golden.natural, data: Buffer.from(bytes.get(source) ?? []).toString("base64") }))
  expect(replacements.every(({ data }) => data !== "")).toBe(true)
  const sources = replacements.map(({ data }) => "data:image/png;base64," + data)
  const ids = [review.sessionId]
  expect(ids).toEqual(Object.keys(viewers.sessions))
  const pictures = (target: Page): Locator => target.locator("img")

  // The product, opened as a user does, after the real upload and media serving.
  const saved = await seedViewers(deskUrl, uploads, snapshot.submissions)
  const id = saved.get(carousel.sample)
  if (!id) throw new Error("No saved ID for r-carousel")
  await openProduct(page, deskUrl, id)
  await expect(page.getByText(review.options[0]?.label ?? "").first()).toBeVisible()
  const productDrag = await act(page, scene)
  expect(productDrag !== undefined).toBe(scene.draw !== undefined)
  await settle(page)
  expect(page.viewportSize()).toEqual(queue.viewport)
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  await prove(page, scene, optionLabels)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const images = pictures(page)
  expect(await readArtwork(images)).toEqual(replacements)
  await expect(page.locator(badgeSelector)).toHaveText(ids, { useInnerText: true })
  await checkLabels(page.locator(badgeSelector), sessionLabels, scene.filename)
  await rejectChangedLabel(page.locator(badgeSelector))
  expect(await footerBox(page, notification)).toEqual(css(viewers.footerButton))
  const frame = productDrag ? await draftFrame(page, productDrag) : undefined
  if (frame) expect.soft(frame.actual, "draft frame of the product").toEqual(frame.expected)

  // Negative controls: the artwork and the draft frame checks reject a constructed fault.
  await replaceArtwork(images, sources.toReversed())
  expect(await readArtwork(images)).not.toEqual(replacements)
  await replaceArtwork(images, sources)
  if (frame && productDrag) {
    const draft = page.locator("[data-mark-draft]")
    await draft.evaluate((element) => { if (element instanceof HTMLElement) element.style.left = "0%" })
    expect((await draftFrame(page, productDrag)).actual).not.toEqual(frame.expected)
  }
  await images.last().evaluate((element) => { element.remove() })
  expect(await readArtwork(images)).not.toEqual(replacements)
}
