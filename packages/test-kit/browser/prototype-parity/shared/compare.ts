import { isDeepStrictEqual } from "node:util"
import { execFileSync } from "node:child_process"

export interface Rectangle {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export function pixels(png: Buffer) {
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const raw = execFileSync("bun", ["-e", `
    import sharp from "sharp"
    const image = sharp(await Bun.stdin.arrayBuffer()).ensureAlpha()
    await Bun.write(Bun.stdout, await image.raw().toBuffer())
  `], { cwd: new URL("../../../../../apps/server/", import.meta.url), input: png, maxBuffer: width * height * 4 + 1 })
  if (raw.length !== width * height * 4) throw new Error("Unexpected RGBA length")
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

export function compareLabels<T extends { text: string; baseline: number }>(
  expected: readonly T[], actual: readonly T[],
) {
  if (actual.length !== expected.length) throw new Error("Wrong session label count")
  return expected.flatMap((label, index) => {
    const result = actual[index]
    return isDeepStrictEqual(label, result) ? [] : [{ index, expected: label, actual: result }]
  })
}
