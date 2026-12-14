import sharp from "sharp"

export const gridWidth = 400
export const gridHeight = 300

// The high bits of x and y enter blue so that the x=256 and y=256 rows stay distinguishable.
export const gridPixel = (x: number, y: number): readonly [number, number, number, number] => [
  x % 256,
  y % 256,
  (7 * x + 13 * y + 128 * (x >> 8) + 64 * (y >> 8)) % 256,
  255,
]

export const gridRaw = (): Uint8Array => {
  const raw = new Uint8Array(gridWidth * gridHeight * 4)
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      raw.set(gridPixel(x, y), (y * gridWidth + x) * 4)
    }
  }
  return raw
}

export const renderGridPng = async (): Promise<Uint8Array> =>
  sharp(gridRaw(), { raw: { width: gridWidth, height: gridHeight, channels: 4 } }).png().toBuffer()

export interface DecodedPixels {
  readonly width: number
  readonly height: number
  readonly rgba: Uint8Array
}

export const decodePixels = async (bytes: Uint8Array): Promise<DecodedPixels> => {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { width: info.width, height: info.height, rgba: data }
}
