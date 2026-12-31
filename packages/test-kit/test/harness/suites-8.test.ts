import { decodeImagePair, evidencePath, imagePair } from "../../browser/image-pair/config.ts"
import { writeFixtureProject } from "../../browser/image-pair/fixture-source.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("resolves image-pair evidence relative to the suite and isolates alternate output", () => Effect.sync(() => {
  const suite = join(import.meta.dirname, "../../browser/image-pair")
  expect(evidencePath(imagePair)).toBe(join(suite, imagePair.evidenceDirectory))
  expect(Object.isFrozen(imagePair)).toBe(true)
  for (const section of Object.values(imagePair)) expect(Object.isFrozen(section)).toBe(true)
  const alternate = decodeImagePair({
    ...imagePair,
    evidenceDirectory: "../alternate/pair/",
    centered: { ...imagePair.centered, scrollError: 0 },
    fade: { ...imagePair.fade, greenOverRed: 0, whiteMin: 255 },
  })
  expect(evidencePath(alternate)).toBe(join(import.meta.dirname, "../../browser/alternate/pair/"))
}))

it.effect("requires all image-pair settings and rejects extra fields at either depth", () => Effect.sync(() => {
  expect(() => decodeImagePair({ ...imagePair, extra: true })).toThrow()
  for (const [name, section] of Object.entries(imagePair)) {
    const incomplete = { ...imagePair }
    Reflect.deleteProperty(incomplete, name)
    expect(() => decodeImagePair(incomplete), name).toThrow()
    if (typeof section !== "object") continue
    const withSection = (value: unknown) => decodeImagePair({ ...imagePair, [name]: value })
    expect(() => withSection({ ...section, extra: true }), name).toThrow()
    for (const field of Object.keys(section)) {
      const partial = { ...section }
      Reflect.deleteProperty(partial, field)
      expect(() => withSection(partial), field).toThrow()
      expect(() => withSection({ ...section, [field]: null }), field).toThrow()
    }
  }
}))

it.effect("rejects unsafe image-pair paths, invalid limits and impossible gestures", () => Effect.sync(() => {
  const { build, viewport, drag, fade, scroll, sticky } = imagePair
  for (const change of [
    { evidenceDirectory: "" }, { evidenceDirectory: "/absolute/" }, { evidenceDirectory: "pair/../" },
    { evidenceDirectory: "file:///tmp/" }, { evidenceDirectory: "../" },
    { build: { ...build, directory: "../output" } }, { build: { ...build, directory: "NODE_MODULES" } },
    { build: { ...build, cleanFlag: "--help" } }, { colorScheme: "auto" },
    { viewport: { ...viewport, wrapped: viewport.desktop } }, { viewport: { ...viewport, height: 1 } },
    { drag: { ...drag, segmentSteps: 0.5 } }, { drag: { ...drag, centeredSteps: 0 } },
    { drag: { ...drag, dividerMinPercent: drag.dividerMaxPercent } },
    { drag: { ...drag, dividerMaxPercent: 101 } }, { drag: { ...drag, savedRatio: 1 } },
    { fade: { ...fade, greenOverBlue: 255 } }, { fade: { ...fade, whiteMin: 256 } },
    { layout: { ...imagePair.layout, sideTop: 0 } }, { layout: { ...imagePair.layout, fitGap: Infinity } },
    { centered: { ...imagePair.centered, scrollError: -1 } }, { scroll: { ...scroll, parentMin: scroll.parentY } },
    { sticky: { ...sticky, cardOffset: NaN } }, { sticky: { ...sticky, stepShiftMin: sticky.stepY } },
  ]) expect(() => decodeImagePair({ ...imagePair, ...change })).toThrow()
}))

it.effect("uses the decoded image-pair build directory in a fresh fixture", () => Effect.scoped(Effect.gen(function*() {
  const root = yield* tempFolder
  const directory = imagePair.build.directory + "-alternate"
  const alternate = decodeImagePair({ ...imagePair, build: { ...imagePair.build, directory } })
  const output = yield* Effect.promise(() => writeFixtureProject(root, import.meta.dirname, alternate.build.directory))
  expect(output).toBe(join(root, directory))
})))
