import { desktop, flows, scale, viewport } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { settings } from "../../browser/theme-screens/settings.ts"
export type Field = "gap" | "height" | "left" | "width" | "right" | "ink"

export type GlyphRole = "title" | "url" | "heading" | "description-1" | "description-2" | "session-label" | "issue-label"

// How the mockup decides a band.
// glyph: a text whose style the prototype or an independent font fit declares. Its glyph ink (top, height, left, width) depends on the renderer
//   that drew the mockup, so it is compared with a control: the same text, style and Geist bytes drawn by the pinned
//   Docker Chrome at independent panel-relative positions. Only its colour is compared with the mockup.
// box: a control box. Its size, insets and colour are compared with the mockup, and its top as the rows from an
//   anchor edge of an earlier box (from the top of the panel when there is none), so no glyph ink enters it.
export type Check =
  | { readonly kind: "glyph" }
  | { readonly kind: "box"; readonly anchor: { readonly role: string; readonly edge: "top" | "bottom" } | null }

// One horizontal band of ink in the panel, in physical pixels at device scale 2.
// top: the first row of the band. gap: blank rows above it (the rows above the first band for the first one).
// left and right: blank columns between the band and the panel edges (the mockup panel is wider than the Chrome panel).
// width: columns from the first to the last ink. A text band is compared by width, a full-width control by its right margin.
// ink: the pixel farthest from white, as rrggbb.
export interface Band {
  readonly role: string
  readonly check: Check
  readonly top: number
  readonly gap: number
  readonly height: number
  readonly left: number
  readonly width: number
  readonly right: number
  readonly ink: string
  // Fields whose value depends on the page the panel previews, not on the panel layout.
  readonly skip?: readonly Field[]
}

export const panelScene = {
  clock: "2026-12-11T21:30:00+01:00",
  viewport: viewport,
  dpr: scale,
  png: desktop,
  note: "a számláló lelóg a fejlécről",
  // The address the mockup prints under the title. The fixture shop is served at it.
  pageUrl: "https://zoldsegbolt.example/kosar",
  markSelector: "#cart-count",
  unset: "Nincs megadva",
  submit: "Beküldés",
  // The family of the historical control drawn against the mockup.
  family: "Geist Variable",
} as const

// The mockup is the PNG the plan shows at f60e93e. It is read from the pinned path, and its hash proves the bytes.
export const referenceFile = {
  path: "packages/test-kit/goldens/extension-flows/bovitmeny-elo-oldal.png",
  sha256: flows.panelDigest,
  // The mockup draws the panel from this column to the right edge. The two columns before it are the panel border.
  panelLeft: 2114,
  // Ink left of this many columns from the panel edge is not the panel (the blue outline of the live page).
  gutter: 8,
} as const

// Measured on the mockup PNG alone (bun and sharp over every row of the panel region),
// before any product measurement. Every value is physical pixels.
const glyph = { kind: "glyph" } as const
export const referenceBands: readonly Band[] = [
  { role: "title", check: glyph, top: 42, gap: 42, height: 25, left: 34, width: 195, right: 537, ink: "0a0a0a", skip: ["right"] },
  { role: "url", check: glyph, top: 96, gap: 29, height: 27, left: 34, width: 442, right: 290, ink: "737373", skip: ["right"] },
  { role: "toggle", check: { kind: "box", anchor: null }, top: 160, gap: 37, height: 64, left: 32, width: 302, right: 432, ink: "0a0a0a", skip: ["right"] },
  // The preview determines the darkest pixel. The layout control supplies its fractional height.
  {
    role: "card", check: { kind: "box", anchor: { role: "toggle", edge: "bottom" } },
    top: 254, gap: 30, height: 642, left: 30, width: 706, right: 30, ink: "0a0a0a", skip: ["ink", "width"],
  },
  {
    role: "separator", check: { kind: "box", anchor: { role: "card", edge: "bottom" } },
    top: 926, gap: 30, height: 2, left: 32, width: 702, right: 32, ink: "e5e5e5", skip: ["width"],
  },
  { role: "heading", check: glyph, top: 970, gap: 42, height: 25, left: 34, width: 229, right: 503, ink: "0a0a0a", skip: ["right"] },
  // The description wraps where the panel ends, and Chrome sets the panel width (360 CSS px here, 383 in the mockup).
  // Its widths follow the wrap: the spec checks the text, the width it wraps in and the line breaks instead.
  { role: "description-1", check: glyph, top: 1012, gap: 17, height: 31, left: 34, width: 660, right: 72, ink: "737373", skip: ["right", "width"] },
  { role: "description-2", check: glyph, top: 1059, gap: 16, height: 26, left: 33, width: 205, right: 528, ink: "737373", skip: ["right", "width"] },
  { role: "session-label", check: glyph, top: 1131, gap: 46, height: 22, left: 34, width: 170, right: 562, ink: "0a0a0a", skip: ["right"] },
  {
    role: "session-select", check: { kind: "box", anchor: { role: "separator", edge: "top" } },
    top: 1178, gap: 25, height: 64, left: 32, width: 702, right: 32, ink: "0a0a0a", skip: ["width"],
  },
  { role: "issue-label", check: glyph, top: 1289, gap: 47, height: 22, left: 34, width: 67, right: 665, ink: "0a0a0a", skip: ["right"] },
  {
    role: "issue-select", check: { kind: "box", anchor: { role: "session-select", edge: "top" } },
    top: 1336, gap: 25, height: 64, left: 32, width: 702, right: 32, ink: "0a0a0a", skip: ["width"],
  },
  // The mockup was drawn on another renderer: its out-of-gamut blue is 1447e6, so the fill is compared as a color token instead.
  {
    role: "submit", check: { kind: "box", anchor: { role: "issue-select", edge: "bottom" } },
    top: 1434, gap: 34, height: 60, left: 34, width: 698, right: 34, ink: "1447e6", skip: ["ink", "width"],
  },
]

// Why each field the panel and the mockup disagree on disagrees, as "<role> <field>". The spec proves each cause.
// glyph: the glyph ink of a declared text. The panel ink equals the control drawn by the pinned Docker Chrome.
// glyph-gap: blank rows between bands whose edges are each glyph ink equal to its control or a box top equal to the
//   mockup from its anchor, so the rows differ only by the glyph ink of the mockup.
// button: the pressed Button's padding-box ink and the gaps to the URL control and the pinned card.
// color-select: the small trigger sets the header height in place of the snug title line.
export const mockupDifferences: Readonly<Record<string, "glyph" | "glyph-gap" | "button" | "color-select" | "submit" | "palette">> = {
  "title ink": "glyph",
  "url ink": "glyph",
  "heading ink": "glyph",
  "heading gap": "glyph-gap",
  "heading left": "glyph",
  "heading width": "glyph",
  "description-1 ink": "glyph",
  "description-2 ink": "glyph",
  "session-label ink": "glyph",
  "issue-label ink": "glyph",
  "separator ink": "palette",
  "session-select ink": "palette",
  "issue-select ink": "palette",
  "title gap": "glyph",
  "title height": "glyph",
  "title left": "glyph",
  "title width": "glyph",
  "url gap": "glyph-gap",
  "url height": "glyph",
  "url left": "glyph",
  "url width": "glyph",
  "toggle gap": "button",
  "toggle height": "button",
  "toggle left": "button",
  "toggle width": "button",
  "toggle ink": "button",
  "card gap": "button",
  "card height": "color-select",
  "heading height": "glyph",
  "description-1 gap": "glyph-gap",
  "description-1 height": "glyph",
  "description-1 left": "glyph",
  "description-2 gap": "glyph-gap",
  "description-2 height": "glyph",
  "description-2 left": "glyph",
  "session-label gap": "glyph-gap",
  "session-label height": "glyph",
  "session-label left": "glyph",
  "session-label width": "glyph",
  "session-select gap": "glyph-gap",
  "issue-label gap": "glyph-gap",
  "issue-label height": "glyph",
  "issue-label left": "glyph",
  "issue-label width": "glyph",
  "issue-select gap": "glyph-gap",
  "submit height": "submit",
  "submit gap": "submit",
}

// Keep the @fontsource-variable/geist 5.3.1 controls of the mockup independent of the release.
export const geistFaces = settings.geistFaces

// The 12 Roboto files in the approved design, including the latin-ext faces used by ő and ű.
export const robotoFaces = {
  "roboto-latin-300-normal": "299f10a52fe1423dd5579ff7e83db8dbea312f1e924f3e06e55839286b4d1c1d",
  "roboto-latin-400-italic": "5d0e978b6560631da2504e1612e91ee1ff959c04adae245eb320ac90cad2ba2f",
  "roboto-latin-400-normal": "425c0713a8176f92273d378599c7eac57de7fafabd4bd0ed457b70eb8f80d371",
  "roboto-latin-500-normal": "5bcc3aa180e7f26f643cd5b2621cd7c2de193d0661d913a94afd3d4881a7a34b",
  "roboto-latin-700-normal": "b9d66d1708156f765ada51939bc24ed259dafa69eb631b36e443680fe9e15879",
  "roboto-latin-900-normal": "7523c0cc7f5c088ab663be51e111b9429a4f15681802a7e027eb658f497a26a8",
  "roboto-latin-ext-300-normal": "ccd24ea4a6eb7d7f2ad3d48078f64ffceb623faad8b4a52943bd7569d995dbec",
  "roboto-latin-ext-400-italic": "ad66d13b1a82df14c8937a7c547809471a3a42e67b0fc06c0aa7955f37b6ece9",
  "roboto-latin-ext-400-normal": "5725eacca97303d8bce26f76cfcaee4393295bbf93c1eb6c3e5e4f260b2da189",
  "roboto-latin-ext-500-normal": "1e597a6e3b163200475089698be3427ab1bb01553493d5b7d53694429948d8ec",
  "roboto-latin-ext-700-normal": "7673803a2d402018b1f726dded5bf2dbf2be4307039e8718f4bea654d6eca249",
  "roboto-latin-ext-900-normal": "5b432d767f3d5f8ff225506caf67bfea71da46f0219c054b43914fbefd11556f",
} as const

// The EggProject light tokens and the ink of the title with the approved mark at scale 2.
export const releasedPanel = {
  family: "Roboto",
  background: 0xfffbf7f5,
  foreground: "0a1230",
  titleInk: "091130",
  muted: "5c6981",
  separator: "dcd5c3",
  primary: "rgb(227, 181, 99)",
  onPrimary: "#16130c",
} as const

export interface TextStyle {
  readonly size: string
  readonly weight: string
  readonly lineHeight: string
}

// The recorded shadcn styles for panel controls, in Tailwind 4 units
// (text-sm 14px over 20px, text-base 16px over 24px, leading-snug 1.375, leading-normal 1.5).
// The independent font fit of run133 defines the reference for the title and URL.
export const declaredText: Readonly<Record<"title" | "url" | "toggle" | "label" | "heading" | "description" | "select" | "submit" | "note", TextStyle>> = {
  // The approved panel uses text-lg for its heading. The original ink remains in referenceBands.
  title: { size: "18px", weight: "600", lineHeight: "28px" },
  // The same fit for the URL (14px/400 score 268.51, runner-up 13px/700 score 1864.02): text-sm text-muted-foreground
  url: { size: "14px", weight: "400", lineHeight: "20px" },
  // apps/extension/src/components/ui/button.tsx:6 text-sm font-medium
  toggle: { size: "14px", weight: "500", lineHeight: "20px" },
  // leading-snug over label.tsx:11 text-sm font-medium
  label: { size: "14px", weight: "500", lineHeight: "19.25px" },
  // font-medium data-[variant=legend]:text-base
  heading: { size: "16px", weight: "500", lineHeight: "24px" },
  // text-sm leading-normal font-normal
  description: { size: "14px", weight: "400", lineHeight: "21px" },
  // text-sm
  select: { size: "14px", weight: "400", lineHeight: "20px" },
  // text-sm font-medium
  submit: { size: "14px", weight: "500", lineHeight: "20px" },
  // text-base, md:text-sm only from 768 CSS px
  note: { size: "16px", weight: "400", lineHeight: "24px" },
}

// The assignment description of the plan (goldens/live-page-submit/prototype.json:17).
export const description = "Nem kötelező. Üresen hagyva a „Nem hozzárendelt” csoportba kerül."

// The recorded foreground and muted foreground colours.
const foreground = "oklch(0.145 0 0)"
const mutedForeground = "oklch(0.556 0 0)"

// The declared texts the controls draw, in band order: the element to observe, the
// declared style, the colour token and the string (goldens/live-page-submit/prototype.json:16-19).
// The description is one paragraph: it gives the description-1 and description-2 bands.
export const glyphControls = [
  { roles: ["title"], selector: "h1", style: "title", color: foreground, text: "Review Desk" },
  { roles: ["url"], selector: "header p", style: "url", color: mutedForeground, text: panelScene.pageUrl },
  { roles: ["heading"], selector: "[data-slot=field-legend]", style: "heading", color: foreground, text: "Mihez tartozik?" },
  { roles: ["description-1", "description-2"], selector: "[data-slot=field-description]", style: "description", color: mutedForeground, text: description },
  { roles: ["session-label"], selector: "label[for=session-select]", style: "label", color: foreground, text: "Munkamenet" },
  { roles: ["issue-label"], selector: "label[for=issue-select]", style: "label", color: foreground, text: "Feladat" },
] as const satisfies readonly {
  readonly roles: readonly GlyphRole[]
  readonly selector: string
  readonly style: keyof typeof declaredText
  readonly color: string
  readonly text: string
}[]

// The insets of the full-width controls in the mockup, 32 physical pixels on each side: the text of the panel
// wraps inside the panel width minus 16 CSS pixels on each side.
export const textInset = 16

// The fill of the submit button, as the prototype declares it (--primary, tailwind blue-700).
export const primary = "oklch(0.488 0.243 264.376)"

export const drawLabel = "Jelölés rajzolása"
export const colorHeight = 28

// The shared panel has a 28px title line, a full-width 44px drawing button,
// and two equal columns for the bordered preview and its note.
export const drawTop = 2 * textInset + 28 + 4 + 20
export const drawHeight = 44
export const cardTop = drawTop + drawHeight + textInset
export const submitHeight = 36
export const columnGap = 12
export const cardStripe = 4

export function panelLayout(previewHeight: number, panelHeight: number) {
  const noteHeight = 14 * 1.375 + 8 + 64
  const cardBottom = cardTop + 3 * 12 + colorHeight + Math.max(previewHeight, noteHeight)
  const separator = cardBottom + 16
  const headingTop = separator + 1 + 16
  const descriptionTop = headingTop + 24
  const sessionTop = descriptionTop + 2 * 21 + 16
  const labelHeight = 14 * 1.375
  const selectHeight = 32
  const selectPitch = labelHeight + 8 + selectHeight + 16
  const titleTop = 16
  const urlTop = titleTop + 28 + 4
  const controlTops = [titleTop, urlTop, headingTop, descriptionTop, sessionTop, sessionTop + selectPitch] as const
  const sessionSelect = sessionTop + labelHeight + 8
  const issueSelect = sessionSelect + selectPitch
  return { controlTops, cardBottom, separator, sessionSelect, issueSelect, submit: panelHeight - textInset - submitHeight, contentBottom: issueSelect + selectHeight + textInset }
}
