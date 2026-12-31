import { storage } from "../../../src/config.ts"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import sharp from "sharp"
import type { PixelArea } from "../../../src/media/images/area.ts"
import { CropAreaError } from "../../../src/media/images/area.ts"
import { ImageDecodeError, ImageService } from "../../../src/media/images/service.ts"
import { withStore } from "../../storage/fixtures.ts"
import { gridHeight, gridRaw, gridWidth, renderGridPng } from "./grid.ts"

const renderJpeg = async (): Promise<Uint8Array> =>
  sharp(gridRaw(), { raw: { width: gridWidth, height: gridHeight, channels: 4 } }).jpeg().toBuffer()

const refusal = (folder: string, bytes: Uint8Array, area: PixelArea) =>
  withStore(folder, Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const images = yield* ImageService
    const error = yield* Effect.flip(images.crop(folder, bytes, area))
    const entries = yield* fs.readDirectory(join(folder, storage.media))
    return { error, entries }
  }).pipe(Effect.provide(ImageService.layer)))

const expectAreaError = (error: unknown, reason: "Empty" | "Fractional" | "Outside") => {
  if (!(error instanceof CropAreaError)) throw new Error(`Expected a CropAreaError, got ${String(error)}`)
  expect(error.reason).toBe(reason)
}

it.effect("rejects corrupt bytes and publishes nothing", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { error, entries } = yield* refusal(folder, new TextEncoder().encode("not a picture"), { left: 0, top: 0, width: 1, height: 1 })
    expect(error).toBeInstanceOf(ImageDecodeError)
    expect(entries).toEqual([])
  })))

it.effect("rejects an empty area and publishes nothing", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const png = yield* Effect.promise(renderGridPng)
    const { error, entries } = yield* refusal(folder, png, { left: 0, top: 0, width: 0, height: 1 })
    expectAreaError(error, "Empty")
    expect(entries).toEqual([])
  })))

it.effect("rejects a fractional area and publishes nothing", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const png = yield* Effect.promise(renderGridPng)
    const { error, entries } = yield* refusal(folder, png, { left: 1.5, top: 0, width: 1, height: 1 })
    expectAreaError(error, "Fractional")
    expect(entries).toEqual([])
  })))

it.effect("rejects an area outside the picture and publishes nothing", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const png = yield* Effect.promise(renderGridPng)
    const { error, entries } = yield* refusal(folder, png, { left: 399, top: 299, width: 2, height: 1 })
    expectAreaError(error, "Outside")
    expect(entries).toEqual([])
  })))

it.effect("rejects a negative fractional area and publishes nothing", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const png = yield* Effect.promise(renderGridPng)
    const { error, entries } = yield* refusal(folder, png, { left: 0, top: 0, width: -0.5, height: 1 })
    expectAreaError(error, "Fractional")
    expect(entries).toEqual([])
  })))

it.effect("rejects broken pixel data and publishes nothing", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const whole = yield* Effect.promise(renderJpeg)
    const broken = whole.subarray(0, Math.floor(whole.length * 0.8))
    const { error, entries } = yield* refusal(folder, broken, { left: 0, top: 0, width: 4, height: 3 })
    expect(error).toBeInstanceOf(ImageDecodeError)
    expect(entries).toEqual([])
  })))
