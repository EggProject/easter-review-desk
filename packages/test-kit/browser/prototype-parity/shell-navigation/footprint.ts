import { parity } from "../config.ts"
import { expect, type Page } from "@playwright/test"
import { footerButton } from "../../../goldens/prototype-parity/shell-navigation/queue.ts"
import { footer, overlayFooter } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { pixels, type Raster, type Rectangle } from "../shared/compare.ts"

interface Point {
  readonly x: number
  readonly y: number
}

export const contains = (rectangle: Rectangle, { x, y }: Point) =>
  x >= rectangle.x && x < rectangle.x + rectangle.width && y >= rectangle.y && y < rectangle.y + rectangle.height

export function changedPixels(reference: Raster, result: Raster, masks: readonly Rectangle[]) {
  if (reference.width !== result.width || reference.height !== result.height) throw new Error("Wrong PNG dimensions")
  const points: Point[] = []
  reference.data.forEach((value, index) => {
    const point = { x: index % reference.width, y: Math.floor(index / reference.width) }
    if (value !== result.data[index] && !masks.some((mask) => contains(mask, point))) points.push(point)
  })
  return points
}

export function enclosing(rectangle: Rectangle, points: readonly Point[]): Rectangle {
  const xs = [rectangle.x, rectangle.x + rectangle.width - 1, ...points.map(({ x }) => x)]
  const ys = [rectangle.y, rectangle.y + rectangle.height - 1, ...points.map(({ y }) => y)]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1 }
}

// Renders the open overlay of the product twice, then once more with only the footer artwork changed to the
// prototype's button label. The differing pixels outside the footer button are the footprint of the overlay's blur.
export async function proveOverlayFooter(page: Page, checking: Raster) {
  const shoot = async () => pixels(await page.screenshot(parity.screenshot))
  const before = await shoot()
  expect(changedPixels(before, await shoot(), []), "the overlay renders the same twice").toEqual([])
  const button = await page.getByText(footer.product, { exact: true }).elementHandle()
  await button.evaluate((element, text) => { element.textContent = text }, footer.prototype)
  const after = await shoot()
  await button.evaluate((element, text) => { element.textContent = text }, footer.product)
  const points = changedPixels(before, after, [footerButton])
  expect(changedPixels(before, after, []).length, "the footer artwork changed inside the button").toBeGreaterThan(points.length)
  console.log("overlay footprint", { pixels: points.length, rectangle: enclosing(footerButton, points) })
  const rect = overlayFooter.rectangle
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      if (contains(footerButton, { x, y })) continue
      const index = y * checking.width + x
      if (after.data[index] !== checking.data[index]) throw new Error(`Unexplained footer pixel at ${String(x)}, ${String(y)}`)
    }
  }
  expect(points.length, "pixels past the footer button").toBe(overlayFooter.pixels)
  expect(enclosing(footerButton, points)).toEqual(overlayFooter.rectangle)
  expect(changedPixels(before, after, [overlayFooter.rectangle]), "pixels past the frozen rectangle").toEqual([])
}
