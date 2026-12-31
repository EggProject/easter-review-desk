import { config } from "@easter-review-desk/review-state/config"
import { describe, expect, it } from "vitest"
import { wordDiff } from "@easter-review-desk/review-state/lib/text-view"
import {
  markButtonPlace,
  passageSegments,
  sideText,
  trimmedPassage,
} from "@easter-review-desk/review-state/lib/text-view-passage"

const shippingBefore =
  "A szállítás díja a rendelés értékétől függ. A pontos összeget a pénztárban látod. Egyes termékek külön díjjal érkeznek."
const shippingAfter =
  "A kézbesítés díja a kosár értékétől függ. A végleges összeget a fizetés előtt látod. Bizonyos összeg felett ingyen szállítunk."
const shipping = wordDiff(shippingBefore, shippingAfter)

describe("side text", () => {
  it("joins the common and the removed words for the before side", () => {
    expect(sideText(wordDiff("one old phrase stays", "one new phrase stays"), "before")).toBe(
      "one old phrase stays"
    )
  })

  it("joins the common and the added words for the after side", () => {
    expect(sideText(wordDiff("one old phrase stays", "one new phrase stays"), "after")).toBe(
      "one new phrase stays"
    )
  })
})

describe("passage segments", () => {
  it("covers the whole after side with its segments", () => {
    const segments = passageSegments(shipping, "after", [])
    expect(segments.map((segment) => segment.text).join("")).toBe(shippingAfter)
  })

  it("cuts a segment at both edges of the mark and names it on the marked parts", () => {
    const segments = passageSegments(shipping, "after", [
      { id: "m-1", start: 108, end: 125 },
    ])
    expect(segments.map((segment) => segment.text).join("")).toBe(shippingAfter)
    const marked = segments.filter((segment) => segment.markIds.length > 0)
    expect(marked.map((segment) => segment.start)).toEqual([108])
    expect(marked[0]?.text).toBe("ingyen szállítunk")
    expect(marked[0]?.markIds).toEqual(["m-1"])
    expect(segments.every((segment) => segment.markIds.length <= 1)).toBe(true)
  })

  it("puts a segment start on every mark edge", () => {
    const segments = passageSegments(shipping, "after", [
      { id: "m-1", start: 108, end: 125 },
      { id: "m-2", start: 110, end: 125 },
    ])
    const starts = segments.map((segment) => segment.start)
    expect(starts).toContain(108)
    expect(starts).toContain(110)
    expect(starts).toContain(125)
    const first = segments.find((segment) => segment.start === 110)
    expect(first?.markIds).toEqual(["m-1", "m-2"])
  })
})

describe("trimmed passage", () => {
  it("drops a leading and a trailing space and keeps the offsets of the quote", () => {
    expect(trimmedPassage(shippingBefore, "before", 43, 82)).toEqual({
      side: "before",
      start: 44,
      end: 81,
      quote: "A pontos összeget a pénztárban látod.",
    })
  })

  it("takes the bounds in either order", () => {
    expect(trimmedPassage(shippingBefore, "before", 82, 43)).toEqual(
      trimmedPassage(shippingBefore, "before", 43, 82)
    )
  })

  it("clamps bounds outside the text and returns null for whitespace only", () => {
    expect(trimmedPassage(shippingBefore, "before", -5, 500)).toEqual({
      side: "before",
      start: 0,
      end: shippingBefore.length,
      quote: shippingBefore,
    })
    expect(trimmedPassage(shippingBefore, "before", 43, 44)).toBeNull()
    expect(trimmedPassage(shippingBefore, "before", 10, 10)).toBeNull()
    expect(trimmedPassage("   ", "before", 0, 3)).toBeNull()
  })
})

describe("mark button place", () => {
  const margin = config.marks.textMarginPx
  const host = { left: 100, top: 200, width: 600 + 2 * margin }

  it("centres the button over the selection, measured from the host", () => {
    expect(markButtonPlace({ left: 300 + margin, top: 260, width: 100 }, host)).toEqual({
      left: 250 + margin,
      top: 60,
    })
  })

  it("keeps the button inside the host at both edges", () => {
    expect(markButtonPlace({ left: 80, top: 260, width: 20 }, host).left).toBe(margin)
    expect(markButtonPlace({ left: host.left + host.width, top: 260, width: 10 }, host).left).toBe(
      host.width - margin
    )
  })

  it("stays at the margin in a host narrower than two margins", () => {
    expect(
      markButtonPlace({ left: 0, top: 0, width: 10 }, { ...host, width: margin })
        .left
    ).toBe(margin)
  })
})
