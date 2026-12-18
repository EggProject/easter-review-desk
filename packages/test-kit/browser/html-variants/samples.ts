import { sampleBundle } from "../../../../docs/prototype/src/lib/sample-html.ts"

export interface CartVariantSpec {
  readonly id: "a" | "b" | "c"
  readonly label: string
  readonly description: string
  readonly recommended: boolean
  readonly layout: "summary-right" | "summary-below" | "summary-sticky"
}

export const CART_VARIANTS: readonly [
  CartVariantSpec,
  CartVariantSpec,
  CartVariantSpec,
] = [
  {
    id: "a",
    label: "Összesítő jobb oldalt",
    description:
      "Széles nézetben az összesítő külön oszlopba kerül a termékek jobb oldalán.",
    recommended: true,
    layout: "summary-right",
  },
  {
    id: "b",
    label: "Összesítő a sorok alatt",
    description: "Az összesítő a terméklista alatt jelenik meg.",
    recommended: false,
    layout: "summary-below",
  },
  {
    id: "c",
    label: "Összesítő rögzített sávban",
    description:
      "Az összesítő görgetés közben is látható a képernyő alján.",
    recommended: false,
    layout: "summary-sticky",
  },
]

export const cartVariantsMeta = {
  sessionId: "s-w22",
  title: "Kosár oldal: hol legyen az összesítő",
  question: "Hol legyen az összesítő a kosár oldalon?",
  kind: "variants",
  issueKey: "SHOP-102",
  page: "Kosár",
  tags: ["kosár", "elrendezés", "összesítő"],
  options: CART_VARIANTS.map((variant) => ({
    id: variant.id,
    label: variant.label,
    description: variant.description,
    recommended: variant.recommended,
    bundle: {
      flavor: "mockup",
      widths: [390, 768, 1280],
      states: [
        {
          folder: variant.id,
          entry: "index.html",
          label: variant.label,
        },
      ],
    },
  })),
  markers: [
    {
      n: 1,
      author: "agent",
      optionId: "a",
      width: 1280,
      anchor: {
        selector: "#summary",
        text: "Összesen 17 970 Ft Tovább a pénztárhoz",
      },
      note: "Nézd meg az összesítő helyét a terméklista jobb oldalán.",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    },
  ],
}

export function variantBundleFiles(
  variant: CartVariantSpec
): ReadonlyArray<{ path: string; content: Buffer }> {
  const bundle = sampleBundle({
    id: variant.id,
    flavor: "mockup",
    layout: variant.layout,
  })
  return Object.entries(bundle.files).map(([path, content]) => ({
    path: `${variant.id}/${path}`,
    content: Buffer.from(content),
  }))
}
