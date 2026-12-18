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
  viewport: { width: 1440, height: 900 },
  dpr: 2,
  png: { width: 2880, height: 1800 },
  note: "a számláló lelóg a fejlécről",
  // The address the mockup prints under the title. The fixture shop is served at it.
  pageUrl: "https://zoldsegbolt.example/kosar",
  markSelector: "#cart-count",
  unset: "Nincs megadva",
  submit: "Beküldés",
  // The family the prototype sets for every text of the panel (apps/web/src/index.css line 22).
  family: "Geist Variable",
} as const

// The mockup is the PNG the plan shows at f60e93e. It is read from the pinned path, and its hash proves the bytes.
export const referenceFile = {
  path: "docs/artifact/site/img/bovitmeny-elo-oldal.png",
  sha256: "298daa117069ce0391f0fddac137b4fae4ac769317b981044608ccc2d4c7e4b2",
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
export const mockupDifferences: Readonly<Record<string, "glyph" | "glyph-gap" | "button" | "color-select">> = {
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
}

// The faces of @fontsource-variable/geist 5.3.1, the release the prototype pins (docs/prototype/package-lock.json:913-916),
// by the sha256 of each woff2 file of the package. The panel must serve exactly these bytes.
export const geistFaces = {
  "geist-cyrillic-ext-wght-normal": "2317fa4bb293c9c0b110e18315d529235c47a0ddd3338cea3d8c7955e927899e",
  "geist-cyrillic-wght-normal": "6894439694946a589d157ece003086960a6a4013d74a813dab7602efdb3d8c09",
  "geist-latin-ext-wght-normal": "824f485b5d26e2f2da3c2b236132ece1bc8e4e43373452950bb0e40548b4313f",
  "geist-latin-wght-normal": "19f9c92546aa300c312235e3125af1b81394d8db9a4bc4a425cd5b641d2d54e1",
  "geist-vietnamese-wght-normal": "8fa40e5d248247735eb97a0bd593b8852440430600d6ba01364c31fe0abc1fe1",
} as const

export interface TextStyle {
  readonly size: string
  readonly weight: string
  readonly lineHeight: string
}

// The text styles the prototype declares for the shadcn parts the panel shows, in Tailwind 4 units
// (text-sm 14px over 20px, text-base 16px over 24px, leading-snug 1.375, leading-normal 1.5).
// The title and the URL have no prototype declaration: the plan marks the panel layout as invented
// (docs/artifact/site-src/pages/bovitmeny.html:83), so the independent font fit of run133 is their source.
export const declaredText: Readonly<Record<"title" | "url" | "toggle" | "label" | "heading" | "description" | "select" | "submit" | "note", TextStyle>> = {
  // docs/extension/product/entrypoints/sidepanel/panel.tsx h1 text-base font-semibold. The prototype declares no title
  // style: an independent FreeType and HarfBuzz fit against the pinned PNG (advisor run133, 16px/600 score 110.25,
  // runner-up 16px/700 score 387.72) fixes size and weight, and Tailwind text-base the line height.
  title: { size: "16px", weight: "600", lineHeight: "24px" },
  // The same fit for the URL (14px/400 score 268.51, runner-up 13px/700 score 1864.02): text-sm text-muted-foreground
  // as docs/prototype/src/components/ui/card.tsx CardDescription.
  url: { size: "14px", weight: "400", lineHeight: "20px" },
  // docs/extension/product/entrypoints/options/components/ui/button.tsx:6 text-sm font-medium
  toggle: { size: "14px", weight: "500", lineHeight: "20px" },
  // docs/prototype/src/components/ui/field.tsx:107 leading-snug over label.tsx:11 text-sm font-medium
  label: { size: "14px", weight: "500", lineHeight: "19.25px" },
  // docs/prototype/src/components/ui/field.tsx:31 font-medium data-[variant=legend]:text-base
  heading: { size: "16px", weight: "500", lineHeight: "24px" },
  // docs/prototype/src/components/ui/field.tsx:134 text-sm leading-normal font-normal
  description: { size: "14px", weight: "400", lineHeight: "21px" },
  // docs/prototype/src/components/ui/select.tsx:41 text-sm
  select: { size: "14px", weight: "400", lineHeight: "20px" },
  // docs/prototype/src/components/ui/button.tsx:6 text-sm font-medium
  submit: { size: "14px", weight: "500", lineHeight: "20px" },
  // docs/prototype/src/components/ui/textarea.tsx:9 text-base, md:text-sm only from 768 CSS px
  note: { size: "16px", weight: "400", lineHeight: "24px" },
}

// The assignment description of the plan (goldens/live-page-submit/prototype.json:17).
export const description = "Nem kötelező. Üresen hagyva a „Nem hozzárendelt” csoportba kerül."

// The colour tokens of the prototype theme (docs/prototype/src/index.css:75 --foreground, :85 --muted-foreground).
const foreground = "oklch(0.145 0 0)"
const mutedForeground = "oklch(0.556 0 0)"

// The declared texts the controls draw, in band order: the element to observe, the
// declared style, the colour token (field.tsx:31 legend and field.tsx:107 label inherit the foreground of body,
// index.css:147, field.tsx:134 description text-muted-foreground) and the string (goldens/live-page-submit/prototype.json:16-19).
// The description is one paragraph: it gives the description-1 and description-2 bands.
export const glyphControls = [
  { roles: ["title"], selector: "h1", style: "title", color: foreground, text: "Review Desk" },
  { roles: ["url"], selector: "header p", style: "url", color: mutedForeground, text: panelScene.pageUrl },
  { roles: ["heading"], selector: "[data-slot=field-legend]", style: "heading", color: foreground, text: "Mihez tartozik?" },
  { roles: ["description-1", "description-2"], selector: "[data-slot=field-description]", style: "description", color: mutedForeground, text: description },
  { roles: ["session-label"], selector: "label[for=session-select]", style: "label", color: foreground, text: "Munkamenet" },
  { roles: ["issue-label"], selector: "label[for=issue-select]", style: "label", color: foreground, text: "Issue" },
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

// The pinned card starts at row 254 including its 1px ring. Its 12px padding and gaps,
// preview, h-7 colour trigger, snug 14px label and min-h-16 textarea precede the separator.
// The legend margins cancel (field.tsx). FieldSet, FieldGroup and Field use gaps of
// 16, 19.75 and 8px respectively. The default select is h-8 (select.tsx).
export const cardTop = 254 / panelScene.dpr + 1
export function panelLayout(previewHeight: number) {
  const cardHeight = 4 * 12 + previewHeight + colorHeight + 14 * 1.375 + 8 + 64
  const cardBottom = cardTop + cardHeight
  const separator = cardBottom + 16
  const headingTop = separator + 1 + 16
  const descriptionTop = headingTop + 24
  const sessionTop = descriptionTop + 2 * 21 + 16
  // The identical fields repeat at the pitch of their two pinned triggers.
  const selectPitch = (1336 - 1178) / panelScene.dpr
  // The header is p-4 over a 24px title line and a gap of 4px: the title at 16, the URL at 44.
  const titleTop = 16
  const urlTop = titleTop + 24 + 4
  const controlTops = [titleTop, urlTop, headingTop, descriptionTop, sessionTop, sessionTop + selectPitch] as const
  return { controlTops, cardBottom, separator, sessionSelect: sessionTop + 14 * 1.375 + 8 }
}
