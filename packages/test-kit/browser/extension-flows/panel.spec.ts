import { themeSheets } from "@easter-review-desk/theme-styles/theme-styles"
import { rendered, contains, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { flows } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { createHash } from "node:crypto"
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, expect, type Page } from "@playwright/test"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { Schema } from "effect"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import {
  cardStripe, columnGap, drawHeight, drawTop, submitHeight, cardTop, colorHeight, declaredText, description, drawLabel, panelLayout, geistFaces, glyphControls, mockupDifferences, panelScene, releasedPanel, robotoFaces, referenceBands, referenceFile, textInset,
  type Band, type Field, type GlyphRole, type TextStyle,
} from "../../goldens/extension-flows/panel.ts"
import { submitSample } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { waitForLiveContent, workerFor } from "../live-page-marks/harness.ts"
import { launchDockedWindow } from "../live-page-submit/docked-window.ts"
import { chooseTarget, configureDesk, markElement, readMarks, typeNote } from "../live-page-submit/harness.ts"
import { openPanel, type OpenedPanel } from "../live-page-submit/panel.ts"
import { pixels, type Raster } from "../review-flows/shared/compare.ts"
import { deskTest } from "../review-flows/shared/service.ts"

const root = fileURLToPath(new URL("../../../../", import.meta.url))
const product = join(root, "apps/extension/")
const extension = join(product, shared.extensionBuild)
const geistPackage = join(root, "packages/test-kit/node_modules/@fontsource-variable/geist/")
const fixtures = fileURLToPath(new URL("../live-page-marks/", import.meta.url))

const test = deskTest()

test.beforeAll(() => {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
})

interface Measured {
  readonly top: number
  readonly gap: number
  readonly height: number
  readonly left: number
  readonly width: number
  readonly right: number
  readonly ink: string
}

const white = 0xffffffff
const hex = (word: number) =>
  [word & 255, (word >> 8) & 255, (word >> 16) & 255].map((value) => value.toString(16).padStart(2, "0")).join("")
const distance = (word: number) => 765 - (word & 255) - ((word >> 8) & 255) - ((word >> 16) & 255)
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

// Rows closer than this belong to one band: the accents of a text line sit apart from its letters.
const mergeRows = flows.mergeRows
// Compare lengths at the physical resolution of the pinned raster.
const physical = (css: number) => Math.round(css * panelScene.dpr)
// The mockup panel runs from its left column to the right edge of the PNG.
const mockupPanelWidth = (panelScene.png.width - referenceFile.panelLeft) / panelScene.dpr
// The session of the desk whose id is the word the select once used for "no target".
const noneSession = "none"
const sessionLabel = "Munkamenet"

// The bands of ink from the top of the panel down. The panel starts at the column `left` of the raster.
export function measureBands(raster: Raster, left: number, gutter: number, background = white): Measured[] {
  const { width, height, data } = raster
  const from = left + gutter
  const found: { top: number; bottom: number; x0: number; x1: number; ink: number }[] = []
  for (let y = 0; y < height; y++) {
    let x0 = width
    let x1 = -1
    let ink = white
    for (let x = from; x < width; x++) {
      const word = data[y * width + x] ?? white
      if (word === background) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      if (distance(word) > distance(ink)) ink = word
    }
    if (x1 < 0) continue
    const last = found.at(-1)
    if (last && y - last.bottom <= mergeRows) {
      last.bottom = y
      last.x0 = Math.min(last.x0, x0)
      last.x1 = Math.max(last.x1, x1)
      if (distance(ink) > distance(last.ink)) last.ink = ink
    } else {
      found.push({ top: y, bottom: y, x0, x1, ink })
    }
  }
  return found.map((band, index) => ({
    top: band.top,
    gap: band.top - (found[index - 1]?.bottom ?? -1) - 1,
    height: band.bottom - band.top + 1,
    left: band.x0 - left,
    width: band.x1 - band.x0 + 1,
    right: width - 1 - band.x1,
    ink: hex(band.ink),
  }))
}

// The mockup draws nothing between the URL and the toggle: a rule there is counted as an extra band, not matched.
export function matchBands(bands: readonly Measured[]) {
  const rule = bands.findLastIndex(({ height }) => height <= 2)
  if (rule < 2) throw new Error("No separator band in the panel")
  return { matched: [...bands.slice(0, 2), ...bands.slice(rule - 2)], extra: rule - 4 }
}

const lengthFields = ["gap", "height", "left", "width", "right"] as const satisfies readonly Field[]
const bandFields = [...lengthFields, "ink"] as const satisfies readonly Field[]
const boxFields = ["height", "left", "width", "right", "ink"] as const satisfies readonly Field[]
// The glyph ink of a declared text against its control: the same rows and columns of the same raster size.
const glyphFields = ["top", "height", "left", "width", "right", "ink"] as const satisfies readonly (keyof Measured)[]

// The fields of a band that the mockup decides, by the check the golden names for it.
const mockupFields = ({ check, skip = [] }: Band): readonly Field[] =>
  (check.kind === "glyph" ? ["ink" as const] : boxFields).filter((field) => !skip.includes(field))

// The rows from the anchor edge of an earlier box to the top of a box, or from the top of the panel.
function boxOffset(bands: readonly Pick<Measured, "top" | "height">[], index: number) {
  const check = referenceBands[index]?.check
  const band = bands[index]
  if (check?.kind !== "box" || !band) return undefined
  if (check.anchor === null) return band.top
  const { role, edge } = check.anchor
  const anchor = bands[referenceBands.findIndex((item) => item.role === role)]
  if (!anchor) throw new Error(`no anchor ${role}`)
  return band.top - (edge === "top" ? anchor.top : anchor.top + anchor.height)
}

// Every field the mockup decides must equal the mockup to the physical pixel, and every box top its rows from its anchor.
export function bandProblems(expected: readonly Band[], actual: readonly Measured[]): string[] {
  if (actual.length !== expected.length) return [`${String(actual.length)} bands, expected ${String(expected.length)}`]
  return expected.flatMap((want, index) => {
    const got = actual[index]
    const fields = mockupFields(want)
      .filter((field) => got?.[field] !== want[field])
      .map((field) => `${want.role} ${field} ${String(got?.[field])}, expected ${String(want[field])}`)
    const [offset, wanted] = [boxOffset(actual, index), boxOffset(expected, index)]
    return offset === wanted ? fields : [...fields, `${want.role} offset ${String(offset)}, expected ${String(wanted)}`]
  })
}

// Every field that differs from the mockup, whatever decides it: the raw differences the golden classifies.
export function rawDifferences(expected: readonly Band[], actual: readonly Measured[]) {
  return expected.flatMap(({ role, skip = [], ...want }, index) => bandFields
    .filter((field) => !skip.includes(field) && actual[index]?.[field] !== want[field])
    .map((field) => ({ key: `${role} ${field}`, got: actual[index]?.[field], expected: want[field] })))
}

// The ink of each declared text against the ink its control drew, field by field and to the physical pixel.
export function glyphProblems(roles: readonly GlyphRole[], actual: readonly Measured[], control: readonly Measured[]) {
  if (actual.length !== roles.length || control.length !== roles.length) {
    return [`${String(actual.length)} panel and ${String(control.length)} control bands, expected ${String(roles.length)}`]
  }
  return roles.flatMap((role, index) => glyphFields
    .filter((field) => actual[index]?.[field] !== control[index]?.[field])
    .map((field) => `${role} ${field} ${String(actual[index]?.[field])}, control ${String(control[index]?.[field])}`))
}

const glyphRoles: readonly GlyphRole[] = glyphControls.flatMap(({ roles }) => roles)
const glyphBands = (bands: readonly Measured[]) =>
  glyphRoles.map((role) => bands[referenceBands.findIndex((band) => band.role === role)]).filter((band) => band !== undefined)

type Cause = (typeof mockupDifferences)[string]

// Whether the measurements prove the cause the golden gives for one raw difference.
export function causeHolds(key: string, cause: Cause, mockupProblems: readonly string[], failedGlyphs: ReadonlySet<string>) {
  const role = key.slice(0, key.lastIndexOf(" "))
  const index = referenceBands.findIndex((band) => band.role === role)
  const decided = (at: number) => {
    const band = referenceBands[at]
    if (band?.check.kind === "glyph") return !failedGlyphs.has(band.role)
    return band?.check.kind === "box" && !mockupProblems.some((problem) => problem.startsWith(`${band.role} offset `))
  }
  switch (cause) {
    case "palette": return key.endsWith(" ink") && ["separator", "session-select", "issue-select"].includes(role)
      && !mockupProblems.some((problem) => problem.startsWith(key + " "))
    case "button": return (role === "toggle" || key === "card gap") && decided(index)
      && !mockupProblems.some((problem) => problem.startsWith("toggle "))
      && (key !== "toggle gap" || !failedGlyphs.has("url"))
    case "submit": return (key === "submit height" || key === "submit gap") && !mockupProblems.some((problem) => problem.startsWith("submit "))
    case "color-select": return key === "card height" && !mockupProblems.some((problem) => problem.startsWith("card "))
    case "glyph": return referenceBands[index]?.check.kind === "glyph" && !failedGlyphs.has(role)
    case "glyph-gap": return key.endsWith(" gap") && decided(index) && decided(index - 1)
      && [index, index - 1].some((at) => referenceBands[at]?.check.kind === "glyph")
  }
}

export function fontProblems(family: string, shown: readonly { readonly name: string; readonly family: string }[]) {
  return shown.filter((item) => item.family.split(",")[0]?.replaceAll('"', "").trim() !== family)
    .map((item) => `${item.name} font ${item.family}, expected ${family} first`)
}

const decodeState = Schema.decodeUnknownSync(Schema.Struct({
  dpr: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  marks: Schema.Number,
  drawing: Schema.Struct({ text: Schema.String, fill: Schema.String, hovered: Schema.Boolean }),
  header: Schema.Struct({ color: Schema.String, top: Schema.Number, height: Schema.Number, right: Schema.Number,
    gap: Schema.Number, centered: Schema.Boolean }),
  preview: Schema.Number,
  note: Schema.String,
  targets: Schema.Array(Schema.String),
  submit: Schema.Struct({ text: Schema.String, disabled: Schema.Boolean, fill: Schema.String }),
  fonts: Schema.Array(Schema.Struct({ name: Schema.String, family: Schema.String })),
}))

const fontTargets = {
  title: "h1", url: "header p", toggle: "button[aria-pressed]", mark: "[data-slot=mark] h2", label: "label",
  note: "textarea", heading: "[data-slot=field-legend]", description: "[data-slot=field-description]",
  select: "#session-select", issue: "#issue-select", submit: "[data-slot=submit]",
}

// The fixture shop answers at the address the mockup shows, so the panel prints the same URL as the mockup.
async function openMockupPage(loaded: ChromeWithExtension) {
  const address = new URL(panelScene.pageUrl)
  await loaded.context.route(`${address.origin}/**`, (route) => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill({ path: join(fixtures, path === address.pathname ? "index.html" : path) })
  })
  const worker = await workerFor(loaded.context, loaded.extensionId)
  await waitForLiveContent(worker)
  const page = await loaded.context.newPage()
  await page.goto(address.href)
  await page.bringToFront()
  const tabId = await worker.evaluate(`chrome.tabs.query({ url: ${JSON.stringify(address.href)} }).then(([tab]) => tab?.id)`)
    .then(Schema.decodeUnknownSync(Schema.UndefinedOr(Schema.Number)))
  if (tabId === undefined) throw new Error(`no tab for ${address.href}`)
  return { page, tabId }
}

// Chrome can expose the panel before the tab has resized. The content script
// normalizes the mark against the viewport at click time, before tab capture.
async function waitForDock(page: Page, panel: OpenedPanel["panel"]) {
  const { width } = await rendered(panel, () => panel.size(), size => size.width > 0)
  expect(width).toBeGreaterThan(0)
  const inset = await rendered(page, () => page.evaluate(() => outerWidth - innerWidth), value => value >= width)
  expect(inset).toBeGreaterThanOrEqual(width)
}

// Every face the panel uses is loaded before a pixel is read: font-display swap paints the fallback first.
const loadedFamilies = (panel: OpenedPanel["panel"]) => panel.evaluate(
  "document.fonts.ready.then((fonts) => [...new Set([...fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replaceAll('\"', '')))])",
).then(Schema.decodeUnknownSync(Schema.Array(Schema.String)))

const readState = (panel: OpenedPanel["panel"]) => panel.evaluate(`(() => ({
  dpr: devicePixelRatio, width: innerWidth, height: innerHeight,
  drawing: (() => {
    const button = document.querySelector('button[data-slot=button][aria-pressed="true"]')
    return { text: button.textContent, fill: getComputedStyle(button).backgroundColor, hovered: button.matches(":hover") }
  })(),
  header: (() => {
    const title = document.querySelector('[data-slot=mark] h2')
    const color = title.parentElement.querySelector('[data-slot=select-trigger][data-size=sm][aria-label="Az 1. jelölés színe"]')
    const t = title.getBoundingClientRect(), c = color.getBoundingClientRect()
    return { color: color.textContent.trim(), top: c.top, height: c.height, right: innerWidth - c.right,
      gap: c.left - t.right, centered: t.top + t.height / 2 === c.top + c.height / 2 }
  })(),
  marks: document.querySelectorAll('[data-slot="mark"]').length,
  preview: document.querySelector('[data-slot="mark"] img')?.naturalWidth ?? 0,
  note: document.querySelector('[data-slot="mark"] textarea')?.value ?? "",
  targets: [...document.querySelectorAll('#session-select, #issue-select')].map((target) => target.textContent.trim()),
  submit: (() => { const button = document.querySelector('[data-slot="submit"]'); return { text: button?.textContent ?? "", disabled: button?.disabled ?? true, fill: button ? getComputedStyle(button).backgroundColor : "missing" } })(),
  fonts: Object.entries(${JSON.stringify(fontTargets)}).map(([name, selector]) => {
    const element = document.querySelector(selector)
    return { name, family: element ? getComputedStyle(element).fontFamily : "missing" }
  }),
}))()`).then(decodeState)

const Box = Schema.Struct({ left: Schema.Number, top: Schema.Number, width: Schema.Number, height: Schema.Number })
const decodePreview = Schema.decodeUnknownSync(Schema.Struct({
  box: Box, image: Box, overlay: Box, natural: Schema.Struct({ width: Schema.Number, height: Schema.Number }),
}))

// The bordered preview, the picture drawn in it and the mark frame, each relative to its container.
const readPreview = (panel: OpenedPanel["panel"]) => panel.evaluate(`(() => {
  const box = document.querySelector('[data-slot="mark-preview"]')
  const image = box?.querySelector('img')
  const overlay = box?.querySelector('[aria-hidden="true"]')
  if (!box || !image || !overlay) throw new Error("missing preview, picture or frame")
  const b = box.getBoundingClientRect(), i = image.getBoundingClientRect(), o = overlay.getBoundingClientRect()
  return {
    box: { left: b.left, top: b.top, width: b.width, height: b.height },
    image: { left: i.left - b.left, top: i.top - b.top, width: i.width, height: i.height },
    overlay: { left: (o.left - i.left) / i.width, top: (o.top - i.top) / i.height, width: o.width / i.width, height: o.height / i.height },
    natural: { width: image.naturalWidth, height: image.naturalHeight },
  }
})()`).then(decodePreview)

const TextFace = Schema.Struct({
  text: Schema.String, width: Schema.Number, roboto: Schema.Number, fallback: Schema.Number, left: Schema.Number, top: Schema.Number,
})
const decodeTypography = Schema.decodeUnknownSync(Schema.Struct({
  faces: Schema.Record(Schema.String, Schema.String),
  loadedRobotoFaces: Schema.Number,
  latinExtended: Schema.Boolean,
  texts: Schema.Array(Schema.Struct({
    name: Schema.String, family: Schema.String, size: Schema.String, weight: Schema.String, lineHeight: Schema.String,
    variation: Schema.String, face: Schema.NullOr(TextFace),
  })),
  description: Schema.Struct({
    text: Schema.String, available: Schema.Number, panel: Schema.Number,
    lines: Schema.Array(Schema.String), predicted: Schema.Array(Schema.String), mockup: Schema.Array(Schema.String),
  }),
}))

// What the panel really renders its text with: the bytes behind every Roboto face it declares, the computed style
// of each text, the width of each text against the same text measured in Roboto and in the fallback face (a textarea
// value is no text node, so the note has its computed style only), the
// fractional origin of each text, and the lines the description breaks into. The PostScript name, the rasterizer,
// the hinting and the antialiasing of a face are not readable from the page: the panel driver speaks no CSS domain.
const readTypography = (panel: OpenedPanel["panel"]) => panel.evaluate(String.raw`(async () => {
  const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  const faces = {}
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) {
    if (!(rule instanceof CSSFontFaceRule) || !rule.style.getPropertyValue("font-family").includes("Roboto")) continue
    const source = /url\("?([^")]+)"?\)/.exec(rule.style.getPropertyValue("src"))?.[1]
    if (!source) continue
    const href = new URL(source, sheet.href ?? location.href).href
    const name = (href.split("/").at(-1) ?? "").replace(/-[A-Za-z0-9_-]{8}\.woff2$/, "")
    faces[name] = hex(await crypto.subtle.digest("SHA-256", await (await fetch(href)).arrayBuffer()))
  }
  const loaded = [...document.fonts].filter((face) => face.status === "loaded" && face.family.includes("Roboto"))
  const latinExtended = loaded.some(face => face.unicodeRange.toUpperCase().includes("U+100-2BA"))
  const textNodes = (element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const nodes = []
    while (walker.nextNode()) if (walker.currentNode.textContent.trim() !== "") nodes.push(walker.currentNode)
    return nodes
  }
  const context = document.createElement("canvas").getContext("2d")
  const measure = (style, family, text) => { context.font = style.fontWeight + " " + style.fontSize + " " + family; return context.measureText(text) }
  const advance = (style, family, text) => {
    const sample = document.createElement("span")
    sample.style.cssText = "position:fixed;visibility:hidden;white-space:pre"
    sample.style.font = style.fontWeight + " " + style.fontSize + " " + family
    sample.textContent = text
    document.body.append(sample)
    const range = document.createRange()
    range.selectNodeContents(sample)
    const width = range.getBoundingClientRect().width
    sample.remove()
    return width
  }
  const targets = ${JSON.stringify(fontTargets)}
  const texts = Object.entries(targets).map(([name, selector]) => {
    const element = document.querySelector(selector)
    const style = getComputedStyle(element)
    const nodes = name === "description" || element instanceof HTMLTextAreaElement ? [] : textNodes(element)
    let face = null
    if (nodes.length > 0) {
      const range = document.createRange()
      const last = nodes.at(-1)
      range.setStart(nodes[0], 0)
      range.setEnd(last, last.length)
      const text = range.toString()
      const box = range.getBoundingClientRect()
      face = {
        text, width: box.width, left: box.left, top: box.top,
        roboto: advance(style, '"Roboto"', text), fallback: advance(style, "sans-serif", text),
      }
    }
    return {
      name, family: style.fontFamily, size: style.fontSize, weight: style.fontWeight, lineHeight: style.lineHeight,
      variation: style.fontVariationSettings, face,
    }
  })
  const paragraph = document.querySelector("[data-slot=field-description]")
  const node = textNodes(paragraph)[0]
  const style = getComputedStyle(paragraph)
  const words = [...node.textContent.matchAll(/\S+/g)]
  const lines = []
  let lineTop
  for (const word of words) {
    const range = document.createRange()
    range.setStart(node, word.index)
    range.setEnd(node, word.index + word[0].length)
    const top = range.getBoundingClientRect().top
    if (top !== lineTop) { lines.push([]); lineTop = top }
    lines.at(-1).push(word[0])
  }
  const wrap = (limit) => words.reduce((out, [word]) => {
    const line = out.at(-1)
    if (line && measure(style, style.fontFamily, [...line, word].join(" ")).width <= limit) line.push(word)
    else out.push([word])
    return out
  }, []).map((line) => line.join(" "))
  const available = paragraph.getBoundingClientRect().width
  return {
    faces, loadedRobotoFaces: loaded.length, latinExtended, texts,
    description: {
      text: paragraph.textContent, available, panel: innerWidth, lines: lines.map((line) => line.join(" ")),
      predicted: wrap(available), mockup: wrap(${String(mockupPanelWidth - 2 * textInset)}),
    },
  }
})()`).then(decodeTypography)

async function readReference() {
  const file = await readFile(join(root, referenceFile.path))
  expect(sha256(file), "the pinned mockup bytes").toBe(referenceFile.sha256)
  return { file, raster: pixels(file) }
}

test("constructed faults are rejected by the panel comparison", async () => {
  const { raster } = await readReference()
  const measured = measureBands(raster, referenceFile.panelLeft, referenceFile.gutter)
  const { matched, extra } = matchBands(measured)
  expect(referenceBands.length).toBeGreaterThan(0)
  expect({ matched, extra }).toEqual({
    matched: referenceBands.map(({ top, gap, height, left, width, right, ink }) => ({ top, gap, height, left, width, right, ink })), extra: 0,
  })
  expect(bandProblems(referenceBands, matched)).toEqual([])
  expect(rawDifferences(referenceBands, matched)).toEqual([])
  // The mockup read one physical column too far right moves every inset.
  const moved = matchBands(measureBands(raster, referenceFile.panelLeft + 1, referenceFile.gutter)).matched
  expect(bandProblems(referenceBands, moved)).not.toEqual([])
  const changed = (bands: readonly Measured[], index: number, change: Partial<Measured>) =>
    bands.map((band, at) => at === index ? { ...band, ...change } : band)
  // One physical pixel either way in any field the mockup decides is one named problem. A box taller or lower by one
  // row also moves the boxes anchored on it, so its problem is named among theirs.
  referenceBands.forEach((want, index) => {
    const band = matched[index]
    if (!band) throw new Error(`no band ${want.role}`)
    for (const field of lengthFields.filter((name) => mockupFields(want).includes(name))) {
      for (const step of [-1, 1]) {
        const value = band[field] + step
        const problems = bandProblems(referenceBands, changed(matched, index, Object.fromEntries([[field, value]])))
        expect(problems, `${want.role} ${field} ${String(step)}`).toContain(`${want.role} ${field} ${String(value)}, expected ${String(band[field])}`)
      }
    }
    if (want.check.kind !== "box") return
    for (const step of [-1, 1]) {
      const problems = bandProblems(referenceBands, changed(matched, index, { top: band.top + step }))
      expect(problems.filter((problem) => problem.startsWith(`${want.role} `)), `${want.role} top ${String(step)}`)
        .toEqual([`${want.role} offset ${String((boxOffset(matched, index) ?? 0) + step)}, expected ${String(boxOffset(matched, index))}`])
    }
  })
  expect(bandProblems(referenceBands, changed(matched, 5, { ink: "0b0a0a" }))).toEqual(["heading ink 0b0a0a, expected 0a0a0a"])
  // One physical pixel either way in any glyph field of any declared text against its control is one named problem.
  const glyphs = glyphBands(matched)
  expect(glyphProblems(glyphRoles, glyphs, glyphs)).toEqual([])
  glyphRoles.forEach((role, index) => {
    const band = glyphs[index]
    if (!band) throw new Error(`no glyph band ${role}`)
    for (const field of glyphFields.filter((name) => name !== "ink")) {
      for (const step of [-1, 1]) {
        expect(glyphProblems(glyphRoles, changed(glyphs, index, Object.fromEntries([[field, band[field] + step]])), glyphs))
          .toEqual([`${role} ${field} ${String(band[field] + step)}, control ${String(band[field])}`])
      }
    }
  })
  expect(glyphProblems(glyphRoles, glyphs.slice(1), glyphs)).not.toEqual([])
  // A cause is proven only by its own evidence: a failed control, a moved box or a vanished problem breaks it.
  expect(causeHolds("heading height", "glyph", [], new Set())).toBe(true)
  expect(causeHolds("heading height", "glyph", [], new Set(["heading"]))).toBe(false)
  expect(causeHolds("toggle height", "glyph", [], new Set())).toBe(false)
  expect(causeHolds("session-select gap", "glyph-gap", [], new Set())).toBe(true)
  expect(causeHolds("session-select gap", "glyph-gap", ["session-select offset 253, expected 252"], new Set())).toBe(false)
  expect(causeHolds("issue-select gap", "glyph-gap", [], new Set())).toBe(true)
  expect(causeHolds("issue-select gap", "glyph-gap", ["issue-select offset 159, expected 158"], new Set())).toBe(false)
  expect(causeHolds("separator ink", "palette", [], new Set())).toBe(true)
  expect(causeHolds("separator ink", "palette", ["separator ink 000000, expected dcd5c3"], new Set())).toBe(false)
  expect(causeHolds("separator width", "palette", [], new Set())).toBe(false)
  expect(causeHolds("url gap", "glyph-gap", [], new Set())).toBe(true)
  expect(causeHolds("url gap", "glyph-gap", [], new Set(["title"]))).toBe(false)
  expect(causeHolds("url gap", "glyph-gap", [], new Set(["url"]))).toBe(false)
  expect(causeHolds("title gap", "glyph", [], new Set())).toBe(true)
  expect(causeHolds("title gap", "glyph", [], new Set(["title"]))).toBe(false)
  expect(causeHolds("toggle gap", "glyph-gap", [], new Set())).toBe(true)
  expect(causeHolds("toggle gap", "glyph-gap", ["toggle offset 161, expected 160"], new Set())).toBe(false)
  expect(causeHolds("toggle gap", "glyph-gap", [], new Set(["url"]))).toBe(false)
  expect(causeHolds("toggle gap", "button", [], new Set(["url"]))).toBe(false)
  expect(causeHolds("toggle ink", "button", ["toggle ink 0a0a0a, expected 436ceb"], new Set())).toBe(false)
  expect(causeHolds("card gap", "button", ["card offset 31, expected 32"], new Set())).toBe(false)
  expect(causeHolds("submit gap", "submit", ["submit offset changed"], new Set())).toBe(false)
  expect(causeHolds("submit height", "submit", ["submit height changed"], new Set())).toBe(false)
  expect(causeHolds("card height", "color-select", ["card height 657, expected 658"], new Set())).toBe(false)
  expect(bandProblems(referenceBands, matched.slice(1))).not.toEqual([])
  expect(bandProblems(referenceBands, [...matched, matched[0] ?? { top: 0, gap: 0, height: 1, left: 0, width: 1, right: 0, ink: "000000" }])).not.toEqual([])
  // A row of rule between the URL and the toggle is an extra band.
  expect(matchBands([...measured.slice(0, 2), { top: 0, gap: 4, height: 2, left: 0, width: 100, right: 0, ink: "e5e5e5" }, ...measured.slice(2)]).extra).toBe(1)
  expect(fontProblems(panelScene.family, [{ name: "title", family: '"Geist Variable", sans-serif' }])).toEqual([])
  expect(fontProblems(panelScene.family, [{ name: "title", family: '"WenQuanYi Zen Hei", Arial, sans-serif' }])).not.toEqual([])
})

interface ControlText {
  readonly roles: readonly GlyphRole[]
  readonly style: TextStyle
  readonly color: string
  readonly text: string
  readonly box: { readonly left: number; readonly top: number; readonly width: number; readonly scrolling?: boolean }
}

const Line = Schema.Struct({ text: Schema.String, left: Schema.Number, top: Schema.Number, width: Schema.Number, height: Schema.Number })
const decodeLines = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  box: Schema.Struct({ left: Schema.Number, top: Schema.Number, width: Schema.Number }),
  lines: Schema.Array(Line),
})))

// The box of each element and the lines its first text breaks into: the words of a line, from the first to the last,
// with the rectangle Chrome lays them out in. The same script reads the panel and the controls.
const linesOf = (selectors: readonly string[]) => `((selectors) => selectors.map((selector) => {
  const element = document.querySelector(selector)
  if (!element) throw new Error("missing " + selector)
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let node = null
  while (walker.nextNode()) if (walker.currentNode.textContent.trim() !== "") { node = walker.currentNode; break }
  if (!node) throw new Error("no text in " + selector)
  const lines = []
  for (const word of node.textContent.matchAll(/\\S+/g)) {
    const range = document.createRange()
    range.setStart(node, word.index)
    range.setEnd(node, word.index + word[0].length)
    const rect = range.getBoundingClientRect()
    const line = lines.at(-1)
    if (line && line.top === rect.top) { line.words.push(word[0]); line.right = rect.right }
    else lines.push({ words: [word[0]], left: rect.left, top: rect.top, right: rect.right, height: rect.height })
  }
  const box = element.getBoundingClientRect()
  return {
    box: { left: box.left, top: box.top, width: box.width },
    lines: lines.map(({ words, left, top, right, height }) => ({ text: words.join(" "), left, top, width: right - left, height })),
  }
}))(${JSON.stringify(selectors)})`

const readLines = (target: { evaluate(script: string): Promise<unknown> }, selectors: readonly string[]) =>
  target.evaluate(linesOf(selectors)).then(decodeLines)

const controlDocument = '<!doctype html><link rel="stylesheet" href="https://fonts.test/wght.css"><body>'
const serveFonts = (page: Page, folder = geistPackage) => page.route("https://fonts.test/**", (route) => {
  const path = new URL(route.request().url()).pathname
  return route.fulfill({ path: join(folder, path === "/wght.css" && folder !== geistPackage ? "fonts.css" : path) })
})

// Draw the historical and released controls with their own fonts and paper.
async function drawControls(
  page: Page, size: { width: number; height: number }, texts: readonly ControlText[], family: string, background = white, titleMark?: string,
) {
  const fonts = texts.map(({ style }) => `${style.weight} ${style.size}/${style.lineHeight} ${family}`)
  await page.evaluate(`(async () => {
    // Keep the routed stylesheet and its font faces across control draws.
    document.body.replaceChildren()
    document.body.style.cssText = "margin:0;background:#${hex(background)}"
    const texts = ${JSON.stringify(texts)}
    const fonts = ${JSON.stringify(fonts)}
    const mark = ${JSON.stringify(titleMark)}
    const icon = new Image(24, 24)
    if (mark) {
      icon.src = mark
      await icon.decode()
    }
    for (const [index, font] of fonts.entries()) await document.fonts.load(font, texts[index].text)
    // Font availability and layout can precede the first painted glyph.
    const painted = new Promise(resolve => {
      const observer = new PerformanceObserver(entries => {
        if (entries.getEntries().some(entry => entry.element === document.getElementById("control-0"))) {
          observer.disconnect()
          resolve()
        }
      })
      observer.observe({ type: "element" })
    })
    texts.forEach(({ roles, text, color, box }, index) => {
      const element = document.createElement(roles[0] === "title" ? "h1" : roles[0] === "url" ? "p" : "div")
      element.id = "control-" + index
      if (index === 0) element.setAttribute("elementtiming", "title")
      element.textContent = text
      element.style.cssText = "position:absolute;margin:0;padding:0;left:" + box.left + "px;top:" + box.top + "px;width:" + box.width + "px;color:" + color
      element.style.font = fonts[index]
      if (mark && roles[0] === "title") {
        Object.assign(element.style, { display: "flex", alignItems: "center", gap: "8px" })
        element.append(icon)
      }
      // An overflowing assignment scrolls on a separate layer. Chrome uses grayscale text there (see the LCD experiment).
      if (box.scrolling) element.style.transform = "translateZ(0)"
      document.body.append(element)
    })
    await Promise.all([document.fonts.ready, painted])
  })()`)
  const loadedFaces = await page.evaluate((name) =>
    [...document.fonts].filter((face) => face.status === "loaded" && face.family.includes(name)).length,
  background === white ? panelScene.family : releasedPanel.family)
  const laid = await readLines(page, texts.map((_, index) => `#control-${String(index)}`))
  return { loadedFaces, lines: laid.map(({ lines }) => lines), bands: measureBands(pixels(await page.screenshot({ clip: { x: 0, y: 0, ...size } })), 0, referenceFile.gutter, background) }
}

const declaredControls = (boxes: readonly ControlText["box"][]): ControlText[] =>
  glyphControls.map(({ roles, style, color, text }, index) => {
    const box = boxes[index]
    if (!box) throw new Error(`no box for ${roles.join(" ")}`)
    return { roles, style: declaredText[style], color, text, box }
  })

const family = `"${panelScene.family}", sans-serif`
const releasedFamily = `"${releasedPanel.family}", sans-serif`

const releasedControls = (boxes: readonly ControlText["box"][]) => declaredControls(boxes).map(control => ({
  ...control,
  color: "#" + (control.roles.some(role => role === "url" || role.startsWith("description-")) ? releasedPanel.muted : releasedPanel.foreground),
}))

// The experiment that separates the renderer from the panel: the declared texts, in
// the same Geist 5.3.1 bytes, drawn by the pinned Docker Chrome at device scale 2 one under the other in the text
// width of the mockup panel, against the ink of the mockup. The same texts under each font hinting switch of Chrome
// are logged to show whether hinting explains the mockup. Every difference is a glyph field: the colour and the band
// of each text are the mockup's.
test("the typography controls against the mockup ink", async ({ page }) => {
  const viewport = { width: mockupPanelWidth, height: flows.sampleHeight }
  const texts = declaredControls(glyphControls.map((_, index) => ({
    left: textInset, top: 20 + index * 80, width: viewport.width - 2 * textInset,
  })))
  const roles = texts.flatMap(control => control.roles)
  const render = async (target: Page) => {
    await serveFonts(target)
    await target.setContent(controlDocument)
    const result = await drawControls(target, viewport, texts, family)
    await expect(target.locator("h1 + p")).toHaveText(panelScene.pageUrl)
    expect(result.loadedFaces, "loaded Geist faces").toBeGreaterThan(0)
    expect(result.bands.length, "one band per line").toBe(roles.length)
    return result.bands
  }
  for (const [name, hash] of Object.entries(geistFaces)) {
    expect(sha256(await readFile(join(geistPackage, "files", `${name}.woff2`))), `${name} bytes`).toBe(hash)
  }
  const reference = await readReference()
  const mockup = matchBands(measureBands(reference.raster, referenceFile.panelLeft, referenceFile.gutter)).matched
  await page.setViewportSize(viewport)
  const bands = await render(page)
  const differences = roles.map((role, index) => {
    const want = mockup[referenceBands.findIndex((band) => band.role === role)]
    const got = bands[index]
    if (!want || !got) throw new Error(`no band ${role}`)
    return { role, fields: (["height", "left", "width", "ink"] as const).filter((field) => got[field] !== want[field])
      .map((field) => `${field} ${String(got[field])}, mockup ${String(want[field])}`) }
  })
  console.log("CONTROLS AGAINST THE MOCKUP", JSON.stringify(differences))
  for (const { role, fields } of differences) {
    expect.soft(fields.filter((field) => field.startsWith("ink ")), `${role} colour against the mockup`).toEqual([])
  }
  for (const flag of flows.chrome.hinting) {
    const browser = await chromium.launch({ args: [flag] })
    try {
      const hinted = await browser.newPage({ viewport, deviceScaleFactor: panelScene.dpr })
      console.log("CONTROLS", flag, JSON.stringify(await render(hinted)))
    } finally {
      await browser.close()
    }
  }
})

// The pointer stays on the pressed button. Its transparent border leaves only the hovered padding box painted.
// A blank image at the fixture aspect ratio retains Chrome's fractional layout at the preview height limit.
async function drawPanelControls(page: Page, width: number, height: number, natural: { width: number, height: number }) {
  const column = (width - 2 * (textInset + 12) - cardStripe - columnGap) / 2
  const { size, weight, lineHeight } = declaredText.toggle
  const { background, primary, onPrimary } = releasedPanel
  await page.setContent(`${controlDocument}
    <style>body{background:#${hex(background)}}</style>
    <button style='position:absolute;left:${String(textInset)}px;top:${String(drawTop)}px;width:${String(width - 2 * textInset)}px;box-shadow:0 0 0 2px #${hex(background)},0 0 0 4px ${primary};display:flex;align-items:center;gap:6px;
      box-sizing:border-box;justify-content:center;height:${String(drawHeight)}px;padding:0 10px 0 8px;border:1px solid transparent;
      background:color-mix(in oklab,${primary} 80%,transparent) padding-box;color:${onPrimary};
      font:${weight} ${size}/${lineHeight} ${releasedFamily}'><span style="width:16px"></span>${drawLabel}</button>
    <div style="visibility:hidden;display:flex;width:${String(column - 2)}px">
      <div style="max-width:100%"><img style="display:block;max-width:100%;max-height:${String(flows.pictureHeight)}px"></div>
    </div>`)
  await page.locator("img").evaluate(async (img: HTMLImageElement, size) => {
    const canvas = document.createElement("canvas")
    canvas.width = size.width
    canvas.height = size.height
    img.src = canvas.toDataURL()
    await Promise.all([img.decode(), document.fonts.ready])
  }, natural)
  const fill = await page.locator("button").evaluate((button) => getComputedStyle(button).backgroundColor)
  const previewHeight = await page.locator("img").evaluate((img) => img.getBoundingClientRect().height + 2)
  const layout = panelLayout(previewHeight, height)
  const [button] = measureBands(pixels(await page.screenshot({ clip: { x: 0, y: 0, width, height: cardTop } })), 0, referenceFile.gutter, background)
  if (!button) throw new Error("missing drawing control")
  const expected = referenceBands.map((band) => {
    switch (band.role) {
      case "toggle": return { ...band, ...button }
      case "card": return { ...band, top: physical(cardTop - 1), height: physical(layout.cardBottom + 1) - physical(cardTop - 1) }
      case "separator": return { ...band, ink: releasedPanel.separator, top: physical(layout.separator) }
      case "title": return { ...band, ink: releasedPanel.titleInk }
      case "url": case "description-1": case "description-2": return { ...band, ink: releasedPanel.muted }
      case "session-select": return { ...band, ink: releasedPanel.foreground, top: physical(layout.sessionSelect) }
      case "issue-select": return { ...band, ink: releasedPanel.foreground, top: physical(layout.issueSelect) }
      case "submit": return { ...band, top: physical(layout.submit + 1), height: physical(submitHeight - 2) }
      default: return { ...band, ink: releasedPanel.foreground }
    }
  })
  return { expected, fill, controlTops: layout.controlTops, previewHeight, column, contentHeight: layout.contentBottom + submitHeight + textInset }
}

test("the real docked panel matches the mockup of the live page", async ({ deskUrl }) => {
  const reference = await readReference()
  const folder = await mkdtemp(join(tmpdir(), "extension-flows-panel-"))
  let loaded: (ChromeWithExtension & { capture(filename: string | URL): Promise<void> }) | undefined
  let opened: OpenedPanel | undefined
  try {
    loaded = await launchDockedWindow(folder, extension, panelScene.viewport.width, panelScene.viewport.height, panelScene.dpr)
    await pinChrome(loaded)
    await configureDesk(loaded.context, loaded.extensionId, deskUrl)
    const { page, tabId } = await openMockupPage(loaded)
    opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    const panel = opened.panel
    await page.bringToFront()
    expect(await rendered(panel, () => panel.evaluate("document.body.innerText"), contains(panelScene.pageUrl))).toContain(panelScene.pageUrl)
    await waitForDock(page, panel)
    await panel.clickText(drawLabel)
    await markElement(page, panel, panelScene.markSelector, 1)
    await typeNote(panel, 0, panelScene.note)
    expect(await rendered(panel, () => readState(panel).then(({ submit }) => submit.disabled), sameValue(false))).toBe(false)
    // Enabling submit starts a fade that can still be in progress at the panel screenshot.
    expect(await panel.evaluate(`(async () => {
      const button = document.querySelector('[data-slot="submit"]')
      await Promise.all(button.getAnimations().map(animation => animation.finished))
      return getComputedStyle(button).opacity
    })()`))
      .toBe("1")
    expect(await rendered(panel, () => loadedFamilies(panel), contains(releasedPanel.family)), "loaded font faces").toContain(releasedPanel.family)
    await panel.evaluate("new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))")

    const state = await readState(panel)
    const [mark] = await readMarks(panel)
    const counter = await page.locator(panelScene.markSelector).boundingBox()
    if (!mark || !counter) throw new Error("Missing mark or counter")
    // The frame is a share of the preview picture, which is the page at its device scale.
    const frame = {
      width: Number.parseFloat(mark.width) / 100 * mark.naturalWidth / panelScene.dpr,
      height: Number.parseFloat(mark.height) / 100 * mark.naturalHeight / panelScene.dpr,
    }
    const preview = await readPreview(panel)
    const typography = await readTypography(panel)
    const glyphs = await readLines(panel, glyphControls.map(({ selector }) => selector))

    const shot = pixels(await panel.screenshot())
    expect.soft(shot.data[0], "EggProject background").toBe(releasedPanel.background)
    const measured = matchBands(measureBands(shot, 0, referenceFile.gutter, releasedPanel.background))
    const outer = await page.evaluate(() => ({ width: outerWidth, height: outerHeight, dpr: devicePixelRatio }))
    console.log("PANEL", JSON.stringify({ frame, counter, outer, preview }))
    console.log("TYPOGRAPHY", JSON.stringify({
      ...typography,
      origins: typography.texts.flatMap(({ name, face }) => face ? [{
        name, css: [face.left, face.top], physical: [face.left * state.dpr, face.top * state.dpr],
      }] : []),
      unavailable: ["PostScript name", "rasterizer", "hinting", "antialiasing mode", "the renderer of the mockup PNG"],
    }))
    console.log("MEASURED", JSON.stringify(measured))
    console.log("REFERENCE", JSON.stringify(matchBands(measureBands(reference.raster, referenceFile.panelLeft, referenceFile.gutter))))

    expect.soft([shot.width, shot.height]).toEqual([physical(state.width), physical(state.height)])
    expect.soft(state.dpr, "panel device scale").toBe(panelScene.dpr)
    // The capture of the display is the window size times its scale, by the launcher's own arguments.
    expect.soft(
      [outer.width * outer.dpr, outer.height * outer.dpr], "window capture size",
    ).toEqual([panelScene.png.width, panelScene.png.height])
    expect.soft(state.marks, "marks in the panel").toBe(1)
    expect.soft(state.preview, "preview picture width").toBeGreaterThan(0)
    expect.soft(state.note, "note").toBe(panelScene.note)
    expect.soft(state.targets, "both selectors empty").toEqual([panelScene.unset, panelScene.unset])
    expect.soft(state.submit, "submit button").toEqual({ text: panelScene.submit, disabled: false, fill: releasedPanel.primary })
    expect.soft([physical(frame.width), physical(frame.height)], "outline against the cart counter")
      .toEqual([physical(counter.width), physical(counter.height)])
    expect.soft(typography.texts.find(({ name }) => name === "title")?.face?.text).toBe("Review Desk")
    expect.soft(typography.texts.find(({ name }) => name === "url")?.face?.text).toBe(panelScene.pageUrl)
    expect.soft(typography.texts.find(({ name }) => name === "label")?.face?.text).toBe("Megjegyzés")
    expect.soft(typography.texts.find(({ name }) => name === "mark")?.face?.text).toBe("1. jelölés")

    // The picture fits one column. The whole picture keeps its ratio, centred, and the
    // frame is the share of the drawn picture that the mark covers.
    const drawnWidth = preview.image.height * preview.natural.width / preview.natural.height
    expect.soft(preview.box.height, "bordered preview height").toBeLessThanOrEqual(flows.previewHeight)
    expect.soft(preview.image.height, "picture height").toBeLessThanOrEqual(flows.pictureHeight)
    expect.soft(physical(preview.image.width), "picture ratio").toBe(physical(drawnWidth))
    expect.soft(physical(preview.image.left), "picture centred").toBe(physical((preview.box.width - preview.image.width) / 2))
    expect.soft(preview.box.height, "picture fills the preview height").toBe(preview.image.height + 2)
    for (const side of ["left", "top", "width", "height"] as const) {
      const extent = side === "left" || side === "width" ? preview.image.width : preview.image.height
      expect.soft(physical(preview.overlay[side] * extent), `frame ${side} on the picture`)
        .toBe(physical(Number.parseFloat(mark[side]) / 100 * extent))
    }

    expect.soft(typography.faces, "Roboto bytes the panel declares").toEqual(robotoFaces)
    expect.soft(typography.loadedRobotoFaces, "loaded Roboto faces").toBeGreaterThan(0)
    expect.soft(typography.latinExtended, "Hungarian latin-ext face loaded").toBe(true)
    for (const { name, size, weight, lineHeight, face } of typography.texts) {
      const role = name === "issue" ? "select" : name
      const styles: Readonly<Record<string, unknown>> = declaredText
      if (role in styles) {
        expect.soft({ size, weight, lineHeight }, `${name} text style`).toEqual(styles[role])
      }
      if (face === null) continue
      expect.soft(face.width, `${name} drawn in Roboto`).toBe(face.roboto)
      expect.soft(face.width, `${name} fallback advance`).not.toBe(face.fallback)
    }
    expect.soft(typography.description.text, "description text").toBe(description)
    expect.soft(typography.description.available, "description wrap width").toBe(state.width - 2 * textInset)
    expect.soft(typography.description.lines, "description line breaks").toEqual(typography.description.predicted)

    // Chrome supplies the viewport. Only the pinned layout and prototype supply text positions.
    const viewport = { width: state.width, height: state.height }
    const blank = await loaded.context.newPage()
    const sheet = themeSheets([]).find(theme => theme.id === "eggproject")
    if (!sheet) throw new Error("Missing EggProject theme")
    await serveFonts(blank, join(dirname(sheet.file), "assets/fonts"))
    const { expected, fill, controlTops, previewHeight, column, contentHeight } = await drawPanelControls(blank, state.width, state.height, preview.natural)
    expect.soft(preview.box.width, "preview fills one column").toBe(column)
    expect.soft(preview.box.height, "independent preview height").toBe(previewHeight)
    expect.soft(state.drawing).toEqual({ text: drawLabel, fill, hovered: true })
    expect.soft(state.header).toMatchObject({ color: "Kék", top: cardTop + 12, height: colorHeight, right: textInset + 12 + colorHeight + flows.headerGap, centered: true })
    expect.soft(state.header.gap).toBe(flows.headerGap)
    expect.soft(preview.box.top).toBe(cardTop + 12 + colorHeight + 12)
    const boxes = controlTops.map((top) => ({ left: textInset, top, width: viewport.width - 2 * textInset, scrolling: contentHeight > viewport.height && top > cardTop }))
    // The title now includes the approved mark. Draw its original independently of the extension bundle.
    const artwork = await readFile(new URL("../../../../docs/design/logo/opus/2/mark.svg", import.meta.url))
    const titleMark = "data:image/svg+xml;base64," + artwork.toString("base64")
    const control = await drawControls(blank, viewport, releasedControls(boxes), releasedFamily, releasedPanel.background, titleMark)
    const shifted = await drawControls(blank, viewport, releasedControls(boxes.map((box) => ({
      ...box, top: box.top + 1 / panelScene.dpr,
    }))), releasedFamily, releasedPanel.background, titleMark)
    expect(shifted.bands.map(({ top }) => top)).toEqual(control.bands.map(({ top }) => top + 1))
    expect(glyphProblems(glyphRoles, shifted.bands, control.bands)).toHaveLength(glyphRoles.length)
    const fallback = await drawControls(blank, viewport, releasedControls(boxes), "sans-serif", releasedPanel.background, titleMark)
    const panelGlyphs = glyphBands(measured.matched)
    const glyphFailures = glyphProblems(glyphRoles, panelGlyphs, control.bands)
    console.log("CONTROLS", JSON.stringify({ panel: glyphs, control: control.lines, bands: control.bands, fallback: fallback.bands }))
    expect.soft(glyphs.map(({ lines }) => lines.map(({ text }) => text).join(" ")), "declared texts")
      .toEqual(glyphControls.map(({ text }) => text))
    expect.soft(control.loadedFaces, "loaded Roboto faces of the controls").toBeGreaterThan(0)
    const lineMetrics = (lines: readonly (typeof Line.Type)[]) => lines.map(({ top, ...line }) => ({ ...line, top: physical(top) }))
    expect.soft(glyphs.map(({ lines }) => lineMetrics(lines)), "independent line positions").toEqual(control.lines.map(lineMetrics))
    expect.soft(glyphFailures, "panel glyph ink against the controls").toEqual([])
    expect.soft(glyphProblems(glyphRoles, panelGlyphs, fallback.bands), "panel glyph ink against fallback controls").not.toEqual([])

    // Every raw difference from the mockup is classified, and each class is proven by its own measurement.
    const mockupProblems = bandProblems(expected, measured.matched)
    expect.soft(mockupProblems, "panel bands against the mockup").toEqual([])
    const raw = rawDifferences(referenceBands, measured.matched)
    console.log("RAW DIFFERENCES", JSON.stringify(raw.map((item) => ({ ...item, cause: mockupDifferences[item.key] }))))

    const failedGlyphs = new Set(glyphFailures.map((problem) => problem.split(" ")[0] ?? ""))
    for (const { key } of raw) {
      const cause = mockupDifferences[key]
      if (!cause) throw new Error(`unclassified difference: ${key}`)
      expect.soft(causeHolds(key, cause, mockupProblems, failedGlyphs), `${key} is ${cause}`).toBe(true)
    }

    expect.soft(measured.extra, "bands between the URL and the toggle").toBe(0)
    expect.soft(fontProblems(releasedPanel.family, state.fonts), "panel fonts").toEqual([])
  } finally {
    await Promise.allSettled([opened?.close(), loaded?.close()])
    await rm(folder, { recursive: true, force: true })
  }
})

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

// The sessions the desk stored for the submissions of one page, from the first snapshot of its event stream.
async function persistedSessions(deskUrl: string, pageUrl: string) {
  const controller = new AbortController()
  const response = await fetch(`${deskUrl}/api/events`, { signal: controller.signal })
  if (!response.ok || response.body === null) throw new Error(`event stream refused: ${String(response.status)}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) throw new Error("the event stream ended without a snapshot")
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue
        const event = decodeEvent(line.slice("data: ".length))
        if (event.kind === "snapshot") {
          return event.state.submissions.filter((item) => item.pageUrl === pageUrl).map((item) => item.sessionId ?? null)
        }
      }
    }
  } finally {
    controller.abort()
  }
}

const shownSession = (panel: OpenedPanel["panel"]) =>
  panel.evaluate('document.querySelector("#session-select")?.textContent?.trim() ?? ""').then(Schema.decodeUnknownSync(Schema.String))

// A one pixel PNG for the seeded submission: its only job is to put the session "none" on the desk.
const seedPicture = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="

// Seeds a desk session named "none", chooses it, clears it to "Nincs megadva", chooses it again and sends one mark.
async function submitToNoneSession(extensionFolder: string, deskUrl: string) {
  await submitSample(deskUrl, {
    pageUrl: "https://seed.example/", pageTitle: "Seed", sessionId: noneSession,
    marks: [{ picture: { src: seedPicture, width: 1, height: 1, x: 0, y: 0, w: 1, h: 1 }, note: "seed" }],
  })
  const folder = await mkdtemp(join(tmpdir(), "extension-flows-panel-none-"))
  let loaded: ChromeWithExtension | undefined
  let opened: OpenedPanel | undefined
  try {
    loaded = await launchDockedWindow(folder, extensionFolder, panelScene.viewport.width, panelScene.viewport.height, panelScene.dpr)
    await pinChrome(loaded)
    await configureDesk(loaded.context, loaded.extensionId, deskUrl)
    const { page, tabId } = await openMockupPage(loaded)
    opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    const panel = opened.panel
    await page.bringToFront()
    expect(await rendered(panel, () => panel.evaluate("document.body.innerText"), contains(panelScene.pageUrl))).toContain(panelScene.pageUrl)

    await panel.clickSelector("#session-select")
    const options = '[data-slot="select-content"][data-open] [role="option"]'
    expect(await rendered(panel, () => panel.evaluate(`[...document.querySelectorAll('${options}')].map(item => item.textContent.trim())`), sameValue([panelScene.unset, noneSession]))).toEqual([panelScene.unset, noneSession])
    await panel.clickSelector(`${options}:last-child`)
    expect(await rendered(panel, () => panel.evaluate('document.querySelector("#session-select").getAttribute("aria-expanded")'), sameValue("false"))).toBe("false")
    const first = await shownSession(panel)
    if (first !== noneSession) return { shown: [first] }
    const shown: string[] = [first]
    for (const option of [panelScene.unset, noneSession]) {
      await chooseTarget(panel, sessionLabel, option)
      shown.push(await shownSession(panel))
    }
    await waitForDock(page, panel)
    await panel.clickText(drawLabel)
    await markElement(page, panel, panelScene.markSelector, 1)
    await typeNote(panel, 0, panelScene.note)
    await panel.enableNetwork()
    const response = panel.waitForResponse("/api/submissions/")
    await panel.clickText(panelScene.submit)
    expect((await response).status, "submission status").toBe(200)
    return { shown, persisted: await persistedSessions(deskUrl, panelScene.pageUrl) }
  } finally {
    await Promise.allSettled([opened?.close(), loaded?.close()])
    await rm(folder, { recursive: true, force: true })
  }
}

test("a desk session named none is chosen, cleared, chosen again and stored as none", async ({ deskUrl }) => {
  expect(await submitToNoneSession(extension, deskUrl)).toEqual({
    shown: [noneSession, panelScene.unset, noneSession],
    persisted: [noneSession],
  })
})

// The same flow on a copy of the built panel whose choice values drop the id prefix, so the session "none" collides
// with the value of "Nincs megadva": the flow must fail where the chosen session is shown.
test("the none session flow rejects a panel whose choice values collide with the empty choice", async ({ deskUrl }) => {
  const folder = await mkdtemp(join(tmpdir(), "extension-flows-panel-collision-"))
  try {
    const broken = join(folder, "chrome-mv3")
    await cp(extension, broken, { recursive: true })
    const chunks = join(broken, "chunks")
    const [bundle, ...others] = (await readdir(chunks)).filter((name) => name.startsWith("sidepanel-") && name.endsWith(".js"))
    if (bundle === undefined || others.length > 0) throw new Error("expected one side panel bundle")
    const source = await readFile(join(chunks, bundle), "utf8")
    const prefix = /(=`none`,[$\w]+=)`id:`/g
    expect(source.match(prefix), "one choice prefix in the side panel bundle").toHaveLength(1)
    await writeFile(join(chunks, bundle), source.replace(prefix, "$1``"))
    const { shown } = await submitToNoneSession(broken, deskUrl)
    expect(shown, "the collision shows the empty choice").toEqual([panelScene.unset])
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
