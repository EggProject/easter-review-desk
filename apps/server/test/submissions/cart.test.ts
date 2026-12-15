import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import sharp from "sharp"

const mediaFolder = new URL("../../../../packages/test-kit/fixtures/prototype/media/", import.meta.url)

// Measured worst SVG rasterisation under 48-process CPU load was 3774 ms; 4x headroom keeps this check deterministic.
const svgRasterisationTimeoutMs = 3_774 * 4

const decodeRgba = (bytes: Uint8Array) =>
  sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

it.effect("keeps picture-55.png pixel-identical to picture-55.svg", () =>
  Effect.gen(function* () {
    const svgPath = fileURLToPath(new URL("picture-55.svg", mediaFolder))
    const pngPath = fileURLToPath(new URL("picture-55.png", mediaFolder))
    const rendered = yield* Effect.promise(() => sharp(svgPath).png().toBuffer({ resolveWithObject: true }))
    const fixture = yield* Effect.promise(() => readFile(pngPath))
    const expected = yield* Effect.promise(() => decodeRgba(rendered.data))
    const actual = yield* Effect.promise(() => decodeRgba(fixture))
    expect({ width: actual.info.width, height: actual.info.height, channels: actual.info.channels }).toStrictEqual({
      width: expected.info.width,
      height: expected.info.height,
      channels: expected.info.channels,
    })
    expect(Buffer.compare(actual.data, expected.data)).toBe(0)
  }), svgRasterisationTimeoutMs)
