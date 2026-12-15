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

const encoder = new TextEncoder()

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
    content: Buffer.from(encoder.encode(content)),
  }))
}
