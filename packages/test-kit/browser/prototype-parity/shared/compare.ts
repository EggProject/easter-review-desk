import { parity } from "../config.ts"
import { isDeepStrictEqual } from "node:util"
import { execFileSync } from "node:child_process"

export interface Rectangle {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export function comparisonBuffer(width: number, height: number) {
  const bytes = width * height * Uint32Array.BYTES_PER_ELEMENT + parity.bufferExtraBytes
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

export function compareLabels<T extends { text: string; baseline: number }>(
  expected: readonly T[], actual: readonly T[],
) {
  if (actual.length !== expected.length) throw new Error("Wrong session label count")
  return expected.flatMap((label, index) => {
    const result = actual[index]
    return isDeepStrictEqual(label, result) ? [] : [{ index, expected: label, actual: result }]
  })
}

export interface DifferenceSample {
  readonly x: number
  readonly y: number
  readonly reference: readonly number[]
  readonly result: readonly number[]
}

export interface DifferenceRegion {
  readonly box: Rectangle
  readonly count: number
  readonly samples: readonly DifferenceSample[]
}

const rgba = (value: number) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24]

export function differenceRegions(reference: Raster, result: Raster, masks: readonly Rectangle[]): DifferenceRegion[] {
  const { width, height } = reference
  if (width !== result.width || height !== result.height) throw new Error("Wrong PNG dimensions")
  const changed = new Set<number>()
  for (let i = 0; i < reference.data.length; i++) {
    if (reference.data[i] === result.data[i]) continue
    const x = i % width
    const y = Math.floor(i / width)
    if (!masks.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)) changed.add(i)
  }
  const regions: DifferenceRegion[] = []
  for (const start of changed) {
    changed.delete(start)
    const members = [start]
    for (let next = 0; next < members.length; next++) {
      const index = members[next] ?? 0
      const x = index % width
      const y = Math.floor(index / width)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          const neighbour = ny * width + nx
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || !changed.has(neighbour)) continue
          changed.delete(neighbour)
          members.push(neighbour)
        }
      }
    }
    let [left, top, right, bottom] = [width, height, 0, 0]
    for (const index of members) {
      const x = index % width
      const y = Math.floor(index / width)
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
    const picks = [...new Set([0, Math.floor(members.length / 2), members.length - 1])]
    regions.push({
      box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 },
      count: members.length,
      samples: picks.map((pick) => {
        const index = members[pick] ?? 0
        return {
          x: index % width, y: Math.floor(index / width),
          reference: rgba(reference.data[index] ?? 0), result: rgba(result.data[index] ?? 0),
        }
      }),
    })
  }
  return regions.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
}
