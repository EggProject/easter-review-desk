import { expect, it } from "vitest"
import {
  ADMIN_PAGES,
  renderSampleScreen,
  type SamplePage,
} from "./sample-screens"
const pages: Record<SamplePage, string[]> = {
  "product-grid": ["price-top", "price-bottom"],
  "checkout-contact": ["with-country", "without-country"],
  "checkout-shipping": ["spec", "result"],
  cart: ["reference", "ours"],
  carousel: ["current", "arrows-edge", "arrows-header", "dots"],
  "audio-card": ["current", "play-overlay", "play-chip"],
  "category-menu": ["default"],
  "product-list": ["skeleton", "loaded"],
  admin: ADMIN_PAGES.map((page) => page.id),
  header: ["badge-teal", "badge-red"],
}
const specs = (Object.entries(pages) as [SamplePage, string[]][]).flatMap(
  ([page, variants]) =>
    variants.map((variant) => ({ page, variant, width: 390 }))
)
it("renders SVG for every page and variant", () => {
  for (const spec of specs) {
    const { svg, height } = renderSampleScreen(spec)
    const openingTag = svg.slice(0, svg.indexOf(">") + 1)
    expect(openingTag).toMatch(/^<svg\b/)
    expect(openingTag).toContain(` width="${spec.width}"`)
    expect(openingTag).toContain(` height="${height}"`)
    expect(svg.endsWith("</svg>")).toBe(true)
    expect(height).toBeGreaterThan(0)
  }
})
it("renders distinct variants of each page", () => {
  for (const [page, variants] of Object.entries(pages) as [
    SamplePage,
    string[],
  ][])
    expect(
      new Set(
        variants.map(
          (variant) => renderSampleScreen({ page, variant, width: 390 }).svg
        )
      ).size
    ).toBe(variants.length)
})
it("adds fees beside the shipping methods in the result", () => {
  const spec = renderSampleScreen({
    page: "checkout-shipping",
    variant: "spec",
    width: 390,
  }).svg
  const result = renderSampleScreen({
    page: "checkout-shipping",
    variant: "result",
    width: 390,
  }).svg
  for (const svg of [spec, result]) {
    expect(svg).toContain("Szállítási módok")
    expect(svg).toContain("Házhozszállítás")
    expect(svg).toContain("Csomagautomata")
  }
  for (const fee of ["1 490 Ft", "990 Ft"]) {
    expect(spec).not.toContain(fee)
    expect(result).toContain(fee)
  }
})
it("makes the narrow grid taller", () => {
  expect(
    renderSampleScreen({
      page: "product-grid",
      variant: "price-top",
      width: 320,
    }).height
  ).toBeGreaterThan(
    renderSampleScreen({
      page: "product-grid",
      variant: "price-top",
      width: 1440,
    }).height
  )
})
it("falls back to the first variant", () => {
  for (const [page, variants] of Object.entries(pages) as [
    SamplePage,
    string[],
  ][])
    expect(
      renderSampleScreen({ page, variant: "unknown", width: 390 }).svg
    ).toBe(renderSampleScreen({ page, variant: variants[0], width: 390 }).svg)
})
it("exposes the requested regions within the picture", () => {
  const cases: [SamplePage, string, string[]][] = [
    ["product-grid", "price-top", ["price", "card-bottom"]],
    ["product-grid", "price-bottom", ["price", "card-bottom"]],
    ["checkout-contact", "with-country", ["country-field"]],
    ["category-menu", "default", ["category-list", "bottom-nav"]],
  ]
  for (const [page, variant, names] of cases) {
    const regions = renderSampleScreen({ page, variant, width: 390 }).regions
    expect(Object.keys(regions)).toEqual(names)
    for (const region of Object.values(regions))
      for (const value of Object.values(region))
        expect(value).toBeGreaterThanOrEqual(0)
    for (const region of Object.values(regions))
      for (const value of Object.values(region))
        expect(value).toBeLessThanOrEqual(1)
  }
  expect(
    renderSampleScreen({
      page: "checkout-contact",
      variant: "without-country",
      width: 390,
    }).regions
  ).toEqual({})
})
it("draws icons without text glyphs", () => {
  for (const spec of specs)
    expect(renderSampleScreen(spec).svg).not.toMatch(/[▶❮❯●›‹]/)
})
it("escapes text in pictures", () => {
  const svg = renderSampleScreen({
    page: "category-menu",
    variant: "default",
    width: 390,
  }).svg
  expect(svg).toContain("Illat és gyertya")
  expect(
    renderSampleScreen({ page: "header", variant: "badge-teal", width: 1440 })
      .svg
  ).toContain("Otthon &amp; konyha")
  expect(
    renderSampleScreen({ page: "admin", variant: "coupons", width: 1440 }).svg
  ).toContain("&lt; 20%")
  for (const spec of specs)
    expect(renderSampleScreen(spec).svg).not.toMatch(
      /<text[^>]*>[^<]*&(?!amp;|lt;|gt;)/
    )
})
it("renders distinct desktop admin pages", () => {
  expect(
    new Set(
      ADMIN_PAGES.map(
        (page) =>
          renderSampleScreen({ page: "admin", variant: page.id, width: 1440 })
            .svg
      )
    ).size
  ).toBe(13)
})
