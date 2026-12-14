import { expect, type Page } from "@playwright/test"

export async function expectPicture(page: Page, reply: unknown, id: string) {
  expect(reply, `capture reply for ${id}`).toEqual({ reviewDesk: "captured", id, dataUrl: expect.stringMatching(/^data:image\/png;base64,/) })
  if (typeof reply !== "object" || reply === null || !("dataUrl" in reply) || typeof reply.dataUrl !== "string") {
    throw new Error(`Missing picture for ${id}`)
  }
  const dataUrl = reply.dataUrl
  expect(Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64").subarray(0, 8))
    .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const target = await page.locator("#target").boundingBox()
  expect(target).toEqual({ x: 0, y: 0, width: 200, height: 100 })
  const pixels = await page.evaluate(async (dataUrl) => {
    const image = new Image()
    image.src = dataUrl
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const drawing = canvas.getContext("2d")
    if (!drawing) throw new Error("Cannot read the capture pixels")
    drawing.drawImage(image, 0, 0)
    const sample = (x: number, y: number) => Array.from(drawing.getImageData(x, y, 1, 1).data)
    const center = sample(200, 100)
    const area = drawing.getImageData(0, 0, 400, 200).data
    const solid = area.every((byte, index) => byte === center[index % 4])
    return {
      viewport: [innerWidth, innerHeight, devicePixelRatio],
      dimensions: [canvas.width, canvas.height],
      center,
      solid,
      outside: [sample(400, 100), sample(200, 200)],
    }
  }, dataUrl)
  expect(pixels, "viewport and upper-left PNG measurement").toEqual({
    viewport: [1440, 900, 2],
    dimensions: [2880, 1800],
    center: [12, 34, 56, 255],
    solid: true,
    outside: [[255, 255, 255, 255], [255, 255, 255, 255]],
  })
  return dataUrl
}
