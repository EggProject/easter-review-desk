import { flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { execFileSync } from "node:child_process"

export interface Rectangle {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export function comparisonBuffer(width: number, height: number) {
  const bytes = width * height * Uint32Array.BYTES_PER_ELEMENT + flows.bufferExtraBytes
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || !Number.isSafeInteger(bytes)) throw new RangeError("Invalid PNG size")
  return bytes
}

export function pixels(png: Buffer) {
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const raw = execFileSync("bun", ["-e", `
    import sharp from "sharp"
    const image = sharp(await Bun.stdin.arrayBuffer()).ensureAlpha()
    await Bun.write(Bun.stdout, await image.raw().toBuffer())
  `], { cwd: new URL("../../../../../apps/server/", import.meta.url), input: png, maxBuffer: comparisonBuffer(width, height) })
  if (raw.length !== width * height * Uint32Array.BYTES_PER_ELEMENT) throw new Error("Unexpected RGBA length")
  return { width, height, data: new Uint32Array(raw.buffer, raw.byteOffset, width * height) }
}

export type Raster = ReturnType<typeof pixels>

export function differences(reference: Raster, result: Raster, masks: readonly Rectangle[]) {
  const { width, height } = reference
  if (width !== result.width || height !== result.height) throw new Error("Wrong PNG dimensions")
  let count = 0
  for (let i = 0; i < reference.data.length; i++) {
    if (reference.data[i] === result.data[i]) continue
    const x = i % width
    const y = Math.floor(i / width)
    if (!masks.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)) count++
  }
  return count
}
