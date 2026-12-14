import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { assertGoldenJson } from "@easter-review-desk-mcp/test-kit/effect/golden-json"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { withStore } from "../../storage/fixtures.ts"
import { decodePixels, gridPixel, gridWidth, renderGridPng } from "./grid.ts"

const interior = { left: 10, top: 20, width: 4, height: 3 } as const

it.effect("measures a 400 by 300 grid", () =>
  Effect.gen(function* () {
    const png = yield* Effect.promise(renderGridPng)
    const images = yield* ImageService
    const size = yield* images.measure(png)
    expect(size).toEqual({ width: 400, height: 300 })
  }).pipe(Effect.provide(ImageService.layer)))

it.effect("cuts the interior area to the stored pixels", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const png = yield* Effect.promise(renderGridPng)
    const golden: unknown = JSON.parse(yield* Effect.promise(() => readFile(new URL("./interior-crop.json", import.meta.url), "utf8")))
    const result = yield* withStore(folder, Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const images = yield* ImageService
      const crop = yield* images.crop(folder, png, interior)
      const bytes = yield* fs.readFile(join(folder, "media", crop.name))
      const decoded = yield* Effect.promise(() => decodePixels(bytes))
      const published = yield* fs.readDirectory(join(folder, "media"))
      return { crop, decoded, published }
    }).pipe(Effect.provide(ImageService.layer)))
    expect(result.crop.width).toBe(4)
    expect(result.crop.height).toBe(3)
    expect(result.published).toEqual([result.crop.name])
    assertGoldenJson(
      { area: interior, width: result.decoded.width, height: result.decoded.height, rgba: Array.from(result.decoded.rgba) },
      golden,
    )
  })))

it.effect("cuts the bottom right pixel to the source pixel", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const png = yield* Effect.promise(renderGridPng)
    const source = yield* Effect.promise(() => decodePixels(png))
    const sourceIndex = (299 * gridWidth + 399) * 4
    const sourcePixel = Array.from(source.rgba.slice(sourceIndex, sourceIndex + 4))
    const result = yield* withStore(folder, Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const images = yield* ImageService
      const crop = yield* images.crop(folder, png, { left: 399, top: 299, width: 1, height: 1 })
      const bytes = yield* fs.readFile(join(folder, "media", crop.name))
      const decoded = yield* Effect.promise(() => decodePixels(bytes))
      return { crop, decoded }
    }).pipe(Effect.provide(ImageService.layer)))
    expect(result.crop.width).toBe(1)
    expect(result.crop.height).toBe(1)
    expect(result.decoded.width).toBe(1)
    expect(result.decoded.height).toBe(1)
    expect(Array.from(result.decoded.rgba)).toEqual(gridPixel(399, 299))
    expect(Array.from(result.decoded.rgba)).toEqual(sourcePixel)
  })))
