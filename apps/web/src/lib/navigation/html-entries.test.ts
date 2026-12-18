import { describe, expect, it } from "vitest"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import type { HtmlReview } from "@/screens/review-html"
import { htmlOrigin, htmlPaneEntries, variantHtmlEntries } from "./html-entries"

const desk = { origin: "https://review.example:8443" }

function page(content: string | undefined) {
  const selectors: string[] = []
  const querySelector = (selector: string) => {
    selectors.push(selector)
    return content === undefined ? null : { content }
  }
  return { selectors, document: { querySelector } as unknown as Pick<ParentNode, "querySelector"> }
}

const bundle = { entry: "index.html", files: { "index.html": "/api/media/r%201/old%20page/index.html" } }
const review = { id: "r 1", rounds: [{ n: 1 }, { n: 2 }] }
const expected = { path: "old page/index.html", url: "https://review.example:10000/html/r%201/2/old%20page/index.html" }

describe("html-entries", () => {
  it("resolves the HTML origin from the index meta element", () => {
    const { selectors, document } = page("https://review.example:10000")
    expect(htmlOrigin(document, desk)).toBe("https://review.example:10000")
    expect(selectors).toStrictEqual(['meta[name="review-desk-html-origin"]'])
  })

  it("falls back to the page origin only when the meta element is absent", () => {
    expect(htmlOrigin(page(undefined).document, desk)).toBe(desk.origin)
  })

  it("builds ordinary and variant HTML entries on the resolved HTML origin", () => {
    const origin = htmlOrigin(page("https://review.example:10000").document, desk)
    const html = { ...review, panes: [{ id: "old", bundle }] } as unknown as HtmlReview
    const variants = { ...review, options: [{ id: "a", bundle }, { id: "b" }] } as unknown as VariantsReview
    expect({ ...htmlPaneEntries(html, origin) }).toStrictEqual({ old: expected })
    expect({ ...variantHtmlEntries(variants, origin) }).toStrictEqual({ a: expected })
  })
})
