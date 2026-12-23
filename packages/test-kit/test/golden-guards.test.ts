import { dimensions, inventory } from "../browser/theme-screens/inventory.ts"
import { it, expect } from "@effect/vitest"
import * as shell from "../browser/app-shell/golden.ts"
import { isThemeTokensRecord, themeTokenNames } from "../browser/app-shell/measure.ts"
import { isImagePairGolden, isReview, isScene } from "../browser/image-pair/golden.ts"
import { isImageVariantsGolden } from "../browser/image-variants/golden.ts"
import { isTextDiffGolden, isStyle, isSide } from "../browser/text-diff/golden.ts"
import { isVideoMarksGolden, isGoldenMarker } from "../browser/video-marks/golden.ts"
import app from "../goldens/app-shell/prototype.json"
import pair from "../goldens/image-pair/prototype.json"
import variants from "../goldens/image-variants/prototype.json"
import text from "../goldens/text-diff/prototype.json"
import video from "../goldens/video-marks/prototype.json"
import { checkShape } from "./guard-cases.ts"

it("validates each shell measurement and both theme token representations", () => {
  checkShape(value => shell.isPrototypeGolden(value), app, true)
  checkShape(value => shell.isSelectedRow(value), app.light.firstRow)
  checkShape(value => shell.isPreviewText(value), app.light.preview)
  const preview = app.light.preview
  expect(shell.isPreviewText({ ...preview, images: [] })).toBe(true)
  expect(shell.isPreviewText({ ...preview, images: [null] })).toBe(false)
  for (const image of preview.images) {
    checkShape(value => shell.isPreviewText({ ...preview, images: [value] }), image)
  }
  checkShape(value => shell.isThemeTokens(value), app.light.tokens)
  checkShape(value => shell.isCollapsedSidebar(value), app.sidebar.light)
  checkShape(value => shell.isViewportOverflow(value), app.scroll.list)
  checkShape(value => shell.isScrollGeometry(value), app.scroll.geometry)
  expect(shell.isScrollGeometry({ ...app.scroll.geometry, thumb: [0] })).toBe(false)
  expect(shell.isScrollGeometry({ ...app.scroll.geometry, viewport: [0, 0, 0, ""] })).toBe(false)
  expect(isThemeTokensRecord(app.dark.tokens)).toBe(true)
  for (const key of themeTokenNames) {
    const tokens: Record<string, string> = { ...app.dark.tokens }
    Reflect.deleteProperty(tokens, key)
    expect(isThemeTokensRecord(tokens)).toBe(false)
    tokens[key] = ""
    expect(isThemeTokensRecord(tokens)).toBe(false)
  }
})

it("checks picture and variant golden data including optional scene fields", () => {
  checkShape(value => isImageVariantsGolden(value), variants, true)
  checkShape(value => isImagePairGolden(value), pair, true)
  for (const review of Object.values(pair.reviews)) checkShape(value => isReview(value), review)
  const scene = { reviewId: "", width: 1, sources: [""] }
  checkShape(value => isScene(value), scene)
  expect(isScene({ ...scene, view: "", size: "", labels: [""] })).toBe(true)
  for (const key of ["view", "size", "labels"]) expect(isScene({ ...scene, [key]: 1 })).toBe(false)
})

it("checks text and video goldens", () => {
  checkShape(value => isTextDiffGolden(value), text, true)
  checkShape(value => isStyle(value), text.added)
  expect(isSide("before")).toBe(true)
  expect(isSide("after")).toBe(true)
  for (const value of [undefined, null, 0, "other"]) expect(isSide(value)).toBe(false)
  checkShape(value => isVideoMarksGolden(value), video, true)
  for (const marker of video.markers) checkShape(value => isGoldenMarker(value), marker)
})

it("expects each screen once per mode, with a PNG header and the right device size", () => {
  const expected = inventory(["klasszikus-light", "klasszikus-dark"])
  expect(expected).toHaveLength(106)
  expect(new Set(expected.map(({ path }) => path)).size).toBe(106)
  for (const mode of ["klasszikus-light", "klasszikus-dark"]) {
    expect(expected.map(({ path }) => path)).toContain(mode + "/nyelvvalaszto-zarva.png")
    expect(expected.map(({ path }) => path)).toContain(mode + "/nyelvvalaszto-nyitva.png")
  }
  expect(expected.filter(({ path }) => path.endsWith("/temavalaszto.png")).map(({ path }) => path))
    .toEqual(["klasszikus-light/temavalaszto.png", "klasszikus-dark/temavalaszto.png"])
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000b4000000708080600000000000000", "hex")
  const desktop = expected.find(({ path }) => path === "klasszikus-dark/varakozok.png")
  expect(dimensions(png)).toEqual(desktop?.size)
  expect(() => dimensions(png.subarray(0, 32))).toThrow("IHDR")
  for (const offset of [0, 11, 12]) {
    const broken = Buffer.from(png)
    broken[offset] = 0
    expect(() => dimensions(broken)).toThrow("IHDR")
  }
  for (const offset of [16, 20]) {
    const resized = Buffer.from(png)
    resized.writeUInt32BE(1, offset)
    expect(dimensions(resized)).not.toEqual(desktop?.size)
  }
})
