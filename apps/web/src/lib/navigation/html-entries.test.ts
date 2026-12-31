import { testTranslations } from "../../../test/translations"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { DeskProvider } from "../desk-context"
import { LeaveGuardProvider } from "../../components/review/leave-guard"
import { ReviewHtmlScreen, type HtmlPaneEntries } from "../../screens/review-html"
import { Schema } from "effect"
import { vi } from "vitest"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { describe, expect, it } from "vitest"
import { htmlOrigin, htmlPaneEntries, variantHtmlEntries } from "./html-entries"

const desk = { origin: "https://review.example:8443" }

function page(content: string | undefined) {
  const selectors: string[] = []
  const querySelector = (selector: string) => {
    selectors.push(selector)
    return content === undefined ? null : { content }
  }
  return { selectors, document: { querySelector } }
}

const bundle = { entry: "index.html", files: { "index.html": `${mediaPrefix}r%201/old%20page/index.html` } }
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
    const html = { ...review, panes: [{ id: "old", bundle }] }
    const variants = { ...review, options: [{ id: "a", bundle }, { id: "b" }] }
    expect({ ...htmlPaneEntries(html, origin) }).toStrictEqual({ old: expected })
    expect({ ...variantHtmlEntries(variants, origin) }).toStrictEqual({ a: expected })
  })
})

it.each([1, 2])("preserves pane identity through entry resolution and decision reads with exactly %i panes", async (count) => {
  await testTranslations("hu")
  vi.resetModules()
  vi.doMock(import("@easter-review-desk/domain-schemas/config"), async (original) => {
    const contract = await original()
    return {
      ...contract,
      contractConfig: contract.decodeContractConfig({ ...contract.contractConfig, minHtmlPanes: count, maxHtmlPanes: count }),
    }
  })
  try {
    const { Html } = await import("@easter-review-desk/domain-schemas/review")
    const { readDecisionDetail } = await import("../../components/decisions/decision-reads")
    const panes = ["a", "b"].map((id) => ({
      id, label: id, bundle: { ...bundle, id, flavor: "mockup", widths: [] },
    }))
    const input = {
      ...review, title: "", question: "", issueKey: "", sessionId: "", page: "", tags: [],
      status: "decided", createdAt: "", options: [], markers: [], comments: [], kind: "html",
      rounds: [{ n: 2, at: "", summary: "" }],
    }
    const decodeHtml = Schema.decodeUnknownSync(Html)
    const detail = (length: number) => ({
      decision: {
        id: "d/1 ?", reviewId: review.id, reviewTitle: "", issueKey: "", sessionId: "",
        outcome: "accepted", optionLabel: "", note: "", at: "",
      },
      round: { kind: "html", n: 2, question: "", options: [], markers: [], panes: panes.slice(0, length) },
    })
    const allowed = detail(count)
    const rejected = detail(count === 1 ? 2 : 1)
    const html = decodeHtml({ ...input, panes: allowed.round.panes })
    const entries = htmlPaneEntries(html, desk.origin)
    const ids = count === 1 ? ["a"] : ["a", "b"]
    expect(Object.keys(entries)).toEqual(ids)
    const render = (available: HtmlPaneEntries) => {
      const screen = createElement(ReviewHtmlScreen, { review: html, htmlOrigin: desk.origin, entries: available, panel: false })
      return renderToStaticMarkup(createElement(DeskProvider, {
        initialState: {
          sessions: [], issues: [], reviews: [html], decisions: [], submissions: [],
          now: "2026-01-01T00:00:00Z", screen: { name: "review", reviewId: html.id },
        },
        children: createElement(LeaveGuardProvider, { children: screen }),
      }))
    }
    const markup = render(entries)
    expect(Array.from(markup.matchAll(/data-html-pane="([^"]+)"/g), (match) => match[1])).toEqual(ids)
    const toggle = 'aria-label="HTML-oldal színsémája"'
    expect(markup.split(toggle)).toHaveLength(2)
    expect(render({})).not.toContain(toggle)
    expect(render({ a: expected })).not.toContain(toggle)
    if (entries.b) expect(render({ b: entries.b })).toContain(toggle)
    expect(() => decodeHtml({ ...input, panes: rejected.round.panes })).toThrow()
    const fetchDetail = vi.fn().mockResolvedValueOnce(Response.json(allowed)).mockResolvedValueOnce(Response.json(rejected))
    vi.stubGlobal("fetch", fetchDetail)
    const signal = new AbortController().signal
    expect((await readDecisionDetail(allowed.decision.id, signal)).round.panes).toEqual(allowed.round.panes)
    expect(fetchDetail).toHaveBeenCalledWith("/api/decisions/d%2F1%20%3F", { signal })
    await expect(readDecisionDetail(allowed.decision.id, signal)).rejects.toThrow()
  } finally {
    vi.unstubAllGlobals()
    vi.doUnmock(import("@easter-review-desk/domain-schemas/config"))
    vi.resetModules()
  }
})
