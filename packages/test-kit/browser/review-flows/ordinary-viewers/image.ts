import { sessionLabels } from "../../../goldens/review-flows/labels.ts"
import { checkLabels, rejectChangedLabel } from "../shared/labels.ts"
import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { basename } from "node:path"
import { expect, type Page } from "@playwright/test"
import { keppar as scene } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/viewers"
import { viewerUploads, seedViewers } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { kepparScrollbar } from "../../../goldens/review-flows/ordinary-viewers/prototype.ts"
import * as golden from "../../../goldens/review-flows/ordinary-viewers/viewers.ts"
import {
  badgeSelector, columns, footer, openProduct, pictures, readArtwork, scrollGeometry, selectedWidth, settle,
} from "./scenes.ts"
import { replaceArtwork } from "../shared/artwork.ts"

const notification = "Értesítések engedélyezése"
const css = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale,
})

interface Fixtures {
  readonly page: Page
  readonly deskUrl: string
}

export async function keppar({ page, deskUrl }: Fixtures) {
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
  const replacements = scene.artwork.map(({ upload: name }) => {
    const asset = upload.files.find((item) => item.name === name)
    if (!asset) throw new Error(`Missing upload ${name}`)
    return { ...golden.keppar.natural, data: Buffer.from(asset.bytes).toString("base64") }
  })
  const sources = replacements.map(({ data }) => "data:image/png;base64," + data)
  const ids = [price.sessionId]
  expect(ids).toEqual(Object.keys(golden.sessions))

  // The product, opened as a user does, after the real upload and media serving.
  const saved = await seedViewers(deskUrl, uploads, snapshot.submissions)
  const id = saved.get(scene.sample)
  if (!id) throw new Error("No saved ID for r-price")
  await openProduct(page, deskUrl, id)
  await expect(selectedWidth(page)).toHaveText(`${String(scene.width)} px`)
  expect(await rendered(page, () => columns(page), sameValue(golden.keppar.columns))).toEqual(golden.keppar.columns)
  await settle(page)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const images = page.locator(pictures)
  expect(await readArtwork(images)).toEqual(replacements)
  await expect(page.locator(badgeSelector)).toHaveText(ids, { useInnerText: true })
  await checkLabels(page.locator(badgeSelector), sessionLabels, scene.filename)
  await rejectChangedLabel(page.locator(badgeSelector))
  expect(await footer(page, notification)).toEqual(css(golden.footerButton))
  const track = await scrollGeometry(page)
  console.log("product scrollbar", JSON.stringify(track))
  expect(track).toMatchObject({
    scrollHeight: golden.keppar.scrollbar.scrollHeight, clientHeight: golden.keppar.scrollbar.clientHeight,
    scrollTop: golden.keppar.scrollbar.scrollTop, overflowY: "scroll", flagged: true,
    track: { height: golden.keppar.scrollbar.trackHeight }, thumb: { height: golden.keppar.scrollbar.thumbHeight },
  })
  expect.soft(track, "scrollbar geometry of the product").toEqual(kepparScrollbar)

  // Negative controls: the scrollbar and the artwork checks reject a constructed fault.
  const thumb = page.locator('[data-slot="scroll-area-thumb"]').first()
  await thumb.evaluate((element) => { element.parentElement?.style.setProperty("--scroll-area-thumb-height", "300px") })
  expect((await scrollGeometry(page)).thumb?.height).not.toBe(golden.keppar.scrollbar.thumbHeight)
  await thumb.evaluate((element) => { element.parentElement?.style.removeProperty("--scroll-area-thumb-height") })
  await replaceArtwork(images, sources.toReversed())
  expect(await readArtwork(images)).not.toEqual(replacements)
  await replaceArtwork(images, sources)
  await images.first().evaluate((element) => { element.remove() })
  expect(await readArtwork(images)).not.toEqual(replacements)
}
