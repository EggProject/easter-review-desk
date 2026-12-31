import { basename } from "node:path"
import { Schema } from "effect"
import sharp from "sharp"
import input from "../../config/theme-screens-klasszikus-changes.json" with { type: "json" }

const digest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const file = Schema.String.check(Schema.isPattern(/^klasszikus-(light|dark)\/[a-z0-9-]+\.png$/))
const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const offset = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0))
const box = Schema.Struct({ x: offset, y: offset, width: positive, height: positive })
const image = { screen: file, before: digest, after: digest }
const schema = Schema.Struct({
  mode: Schema.Struct({
    change: Schema.Literal(1),
    element: Schema.Literal("html"),
    screens: Schema.NonEmptyArray(Schema.Struct(image)),
  }),
  alert: Schema.Struct({
    change: Schema.Literal(2),
    element: Schema.Literal('[data-choices-status="error"]'),
    box,
    screens: Schema.NonEmptyArray(Schema.Struct({ ...image, pixels: positive })),
  }),
  options: Schema.Struct({
    change: Schema.Literal(3),
    element: Schema.Literal("#root"),
    screens: Schema.NonEmptyArray(Schema.Struct({ screen: file, isolated: digest })),
  }),
  html: Schema.Struct({
    changes: Schema.Tuple([Schema.Literal(4), Schema.Literal(5)]),
    element: Schema.Literal('[data-testid="html-viewer"]'),
    screens: Schema.NonEmptyArray(Schema.Struct({ ...image, pixels: positive, box })),
  }),
  unchanged: digest,
  feedback: Schema.NonEmptyArray(Schema.Struct(image)),
  branding: Schema.Array(Schema.Struct(image)),
  preferences: Schema.NonEmptyArray(Schema.Struct(image)),
  extensionGuide: Schema.NonEmptyArray(Schema.Struct({ ...image, pixels: positive, box })),
  language: Schema.Struct({
    screens: Schema.NonEmptyArray(Schema.Struct({ ...image, pixels: positive, box })),
    selectors: Schema.NonEmptyArray(Schema.Struct({ screen: file, after: digest })),
  }),
})

export const changes = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(input)
export const original = (screen: string) => `klasszikus-before/${screen}`
export const beforePreferences = (screen: string) => original(`preferences/${screen}`)
const guideScreens = new Set(changes.extensionGuide.map(({ screen }) => screen))
export const beforeExtensionGuide = (screen: string) => guideScreens.has(screen) ? original(`extension-guide/${screen}`) : screen
const languageScreens = new Set(changes.language.screens.map(({ screen }) => screen))
export const beforeLanguage = (screen: string) => languageScreens.has(screen) ? original(`language/${screen}`) : screen
const revised = new Set(changes.feedback.map(({ screen }) => screen))
const extensionFiles = new Set(changes.mode.screens.map(({ screen }) => basename(screen)))

const beforeBranding = new Map(changes.branding.map(({ screen }) => [screen, original(`branding/${screen}`)]))

// Resolve the first replacement after each review, keeping the earlier extension pictures from issue 534.
export function afterFeedback(screen: string) {
  if (revised.has(screen) && extensionFiles.has(basename(screen))) return original(`issue-534/${screen}`)
  return beforeBranding.get(screen) ?? beforeLanguage(screen)
}

export function beforeFeedback(screen: string) {
  return revised.has(screen) ? original(`feedback/${screen}`) : afterFeedback(screen)
}

const afterMode = (screen: string) => original(`after-mode/${screen}`)
const modeScreens = new Set(changes.mode.screens.map(({ screen }) => screen))
const alertScreens = new Set(changes.alert.screens.map(({ screen }) => screen))
export const changedScreens = new Set([...modeScreens, ...alertScreens, ...changes.html.screens.map(({ screen }) => screen)])

// The dark error panel has two independent changes. Keep the approved intermediate
// picture so the border can be checked without treating the whole panel as changed.
export function afterModeChange(screen: string) {
  return alertScreens.has(screen) ? afterMode(screen) : beforeFeedback(screen)
}

export function beforeAlertChange(screen: string) {
  return modeScreens.has(screen) ? afterMode(screen) : original(screen)
}

export function archivedPictures(current: readonly { path: string, size: { width: number, height: number } }[]) {
  const archived = []
  for (const { path, size } of current) {
    if (revised.has(path)) archived.push({ path: beforeFeedback(path), size })
    const accepted = afterFeedback(path)
    if (accepted !== beforeLanguage(path)) archived.push({ path: accepted, size })
    if (guideScreens.has(path)) archived.push({ path: beforeExtensionGuide(path), size })
    if (languageScreens.has(path)) archived.push({ path: beforeLanguage(path), size })
    if (changes.preferences.some(item => item.screen === path)) archived.push({ path: beforePreferences(path), size })
    if (changedScreens.has(path)) archived.push({ path: original(path), size })
    if (modeScreens.has(path) && alertScreens.has(path)) archived.push({ path: afterMode(path), size })
  }
  return archived
}

// Decoding in this process keeps libvips loaded for every picture of a test.
async function raster(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.channels !== Uint32Array.BYTES_PER_ELEMENT) throw new Error("Unexpected RGBA length")
  return { width: info.width, height: info.height, data: new Uint32Array(data.buffer, data.byteOffset, info.width * info.height) }
}

export async function changedPixels(before: Buffer, after: Buffer) {
  const [first, last] = await Promise.all([raster(before), raster(after)])
  if (first.width !== last.width || first.height !== last.height) throw new Error("Image dimensions differ")
  let x = first.width, y = first.height, maxX = -1, maxY = -1, count = 0
  for (let i = 0; i < first.data.length; i++) {
    if (first.data[i] === last.data[i]) continue
    const column = i % first.width
    const row = Math.floor(i / first.width)
    x = Math.min(x, column)
    y = Math.min(y, row)
    maxX = Math.max(maxX, column)
    maxY = Math.max(maxY, row)
    count++
  }
  return { pixels: count, box: { x, y, width: maxX - x + 1, height: maxY - y + 1 } }
}
