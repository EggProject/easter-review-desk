import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import type { SubmitRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import sharp from "sharp"

export const cartTargets = { issueKey: "SHOP-101", sessionId: "s-coord" }

interface EncodedPicture {
  readonly src: string
  readonly width: number
  readonly height: number
}

const picture = (data: Buffer, width: number, height: number): EncodedPicture => ({
  src: `data:image/png;base64,${data.toString("base64")}`,
  width,
  height,
})

async function loadPictures(): Promise<readonly [EncodedPicture, EncodedPicture]> {
  // Pre-rendered from the adjacent picture-55.svg fixture so tests avoid librsvg/fontconfig rasterization under CPU load.
  const pagePath = fileURLToPath(new URL("../../../../packages/test-kit/fixtures/prototype/media/picture-55.png", import.meta.url))
  const pageBytes = await readFile(pagePath)
  const { width, height } = await sharp(pageBytes).metadata()
  const second = await sharp(pageBytes).extract({ left: 24, top: 110, width: 342, height: 74 })
    .png().toBuffer({ resolveWithObject: true })
  return [
    picture(pageBytes, width, height),
    picture(second.data, second.info.width, second.info.height),
  ]
}

export async function cartSubmission(): Promise<typeof SubmitRequest.Type> {
  const [ours, second] = await loadPictures()
  return {
    pageUrl: "https://shop.example/kosar",
    pageTitle: "Kosár",
    marks: [
      {
        picture: { ...ours, x: 0.69, y: 0.275, w: 0.19, h: 0.07 },
        note: "A termék ára nehezen olvasható.",
      },
      {
        picture: { ...second, x: 0, y: 0, w: 1, h: 1 },
        note: "",
      },
    ],
  }
}
