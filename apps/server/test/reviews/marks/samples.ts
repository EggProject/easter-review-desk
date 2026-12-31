import type { SaveMarkRequest, UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect, Struct } from "effect"
import sharp from "sharp"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"

export const region = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } as const
const withoutRegion = { x: 0, y: 0, w: 0, h: 0 } as const
export const image = { path: "card.png", width: 390, commit: "original" } as const
export const imageSide = { id: "a", label: "Before", images: [image] } as const
export const htmlPaths = ["before/cart.html", "after/cart.html", "after/details.html"] as const
export const htmlMarkup = Buffer.from('<button id="row-apron">Kosár</button>')
export const htmlBundle = {
  flavor: "prototype", widths: [390],
  states: [
    { folder: "before", entry: "cart.html", label: "Before" },
    { folder: "after", entry: "cart.html", label: "After" },
  ],
} as const

export const imageBytes = Effect.promise(() => {
  const width = 390
  const height = 50
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 3
      pixels[offset] = x % 256
      pixels[offset + 1] = y
      pixels[offset + 2] = 100
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer()
})

const user = { author: "user", note: "Keep the button in the cart." } as const

export const textItem = {
  ...base, kind: "text",
  before: { label: "Before", text: "A Kosár üres." },
  after: { label: "After", text: "Tovább a pénztárhoz." },
} satisfies UploadMeta

export const textMark = {
  ...user, ...withoutRegion, kind: "text",
  passage: { side: "before", start: 2, end: 7, quote: "Kosár" },
} as const satisfies SaveMarkRequest

export const htmlSample = Effect.fnUntraced(function* (folder: string) {
  const capture = yield* picture(18, 123)
  const originalCapture = yield* picture(19, 85)
  const htmlMark = {
    ...region, ...user, kind: "html", sideId: "b", width: 390, color: "blue",
    htmlPage: htmlPaths[2], note: "Itt nézd a gombot.", anchor: { selector: "#row-apron", text: "Kosár" },
    picture: { ...region, width: 18, height: 24, src: `data:image/png;base64,${capture.toString("base64")}` },
  } as const satisfies SaveMarkRequest
  const agent = {
    ...asAgent(htmlMark), sideId: "a", htmlPage: htmlPaths[0],
    picture: { ...htmlMark.picture, width: 19, src: `data:image/png;base64,${originalCapture.toString("base64")}` },
  } as const
  const meta = { ...base, kind: "html", html: htmlBundle, markers: [agent] } satisfies UploadMeta
  const file = yield* zipFile(folder, htmlPaths.map((path) => member(path, htmlMarkup)))
  return { meta, agent, mark: htmlMark, file, capture, originalCapture }
})

export const asAgent = (mark: SaveMarkRequest, n = 1) => ({
  ...Struct.omit(mark, ["kind"]), n, author: "agent", note: "Does the cart button have enough space?",
} as const)
