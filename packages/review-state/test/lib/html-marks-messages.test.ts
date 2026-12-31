import { describe, expect, it } from "@effect/vitest"
import { frameReceiptLimit } from "@easter-review-desk/frame-messages/frame-messages"
import { frameReady, fromFrame, parseFrameMessage } from "@easter-review-desk/review-state/lib/html-marks-messages"

const token = "a".repeat(32)
const pane = {}
const rect = { x: 0.25, y: 0.75, w: 0.5, h: 1 }
const anchor = { selector: "#target", text: "original" }
const draft = { desk: "draft", token, width: 390, anchor, view: rect, ...rect }

function receive(data: unknown, source = pane) {
  const event = { source, origin: "null", isTrusted: true }
  return fromFrame(event, pane) ? parseFrameMessage(data, token) : undefined
}

describe("frame message acceptance", () => {
  it.each(["ready", "draft-cancel"])("returns only the kind for %s", (desk) => {
    expect(receive({ desk, token, width: 10001, path: "other.html" })).toEqual({ desk })
  })

  it("decodes a ready receipt only for the matching challenge", () => {
    const binding = { reviewId: "review", round: 1, path: "index.html", token, proof: "b".repeat(64) }
    const challenge = "c".repeat(32)
    const ready = { desk: "ready", token: challenge, receipt: JSON.stringify(binding) }
    expect(frameReady(ready, challenge)).toEqual(binding)
    expect(frameReady(ready, "d".repeat(32))).toBeUndefined()
  })

  it("fits the longest escaped ZIP path and accepts receipts only through the length limit", () => {
    const binding = {
      reviewId: "00000000-0000-4000-8000-000000000000", round: Number.MAX_SAFE_INTEGER,
      path: "\u0001".repeat(0xffff), token, proof: "b".repeat(64),
    }
    const challenge = "c".repeat(32)
    const encoded = JSON.stringify(binding)
    expect(encoded.length).toBeLessThanOrEqual(frameReceiptLimit)
    // Trailing whitespace keeps both sizes valid JSON.
    const ready = { desk: "ready", token: challenge, receipt: encoded.padEnd(frameReceiptLimit) }
    expect(frameReady(ready, challenge)).toEqual(binding)
    expect(frameReady({ ...ready, receipt: ready.receipt + " " }, challenge)).toBeUndefined()
  })

  it("accepts a one-character selector with exact draft fields", () => {
    expect(receive({ ...draft, anchor: { selector: "x", text: "text" } })).toEqual({
      desk: "draft", width: 390, anchor: { selector: "x", text: "text" }, ...rect, view: rect,
    })
  })

  it.each([1, 10000])("accepts width %s and exact boundary content", (width) => {
    const found = Array.from({ length: 200 }, (_, index) => String(index).padStart(100, "0"))
    expect(receive({ desk: "status", token, width, found })).toEqual({ desk: "status", width, found })
    const text = `${"ab".repeat(100)}tail`
    const selector = "x".repeat(4000)
    const inputs = { x: -0.25, y: 1.25, w: 0.5, h: 1 }
    const clamped = { x: 0, y: 1, w: 0.5, h: 1 }
    expect(receive({ ...draft, ...inputs, view: inputs, width, anchor: { text, selector } })).toEqual({
      desk: "draft", anchor: { selector, text: text.slice(0, 200) }, width, ...clamped, view: clamped,
    })
  })

  it("accepts only a trusted event from the pane with the sandboxed null origin", () => {
    const event = { source: pane, origin: "null", isTrusted: true }
    expect(fromFrame(event, pane)).toBe(true)
    expect(fromFrame({ ...event, isTrusted: false }, pane)).toBe(false)
    expect(fromFrame({ ...event, origin: "https://example.test" }, pane)).toBe(false)
    expect(fromFrame(event, undefined)).toBe(false)
    expect(fromFrame({ ...event, source: null }, null)).toBe(false)
  })

  it("rejects a wrong window, signal, and unknown kind", () => {
    expect(receive(null)).toBeUndefined()
    expect(receive({ desk: "status", token, width: 390 })).toBeUndefined()
    expect(receive(draft, {})).toBeUndefined()
    expect(receive({ ...draft, token: "b".repeat(32) })).toBeUndefined()
    expect(receive({ ...draft, token: undefined })).toBeUndefined()
    expect(receive({ ...draft, desk: "unknown" })).toBeUndefined()
  })

  it.each([0, 1.5, 10001, NaN, Infinity, undefined])("rejects width %s for status and draft", (width) => {
    expect(receive({ desk: "status", token, width, found: [] })).toBeUndefined()
    expect(receive({ ...draft, width })).toBeUndefined()
  })

  it.each([0, 4001])("rejects selector length %s", (length) => {
    expect(receive({ ...draft, anchor: { ...anchor, selector: "x".repeat(length) } })).toBeUndefined()
  })

  it("rejects an oversized list and malformed identifiers", () => {
    for (const found of [Array.from({ length: 201 }, () => "id"), ["x".repeat(101)], [1]]) {
      expect(receive({ desk: "status", token, width: 390, found })).toBeUndefined()
    }
  })

  it("rejects an oversized list before reading its items", () => {
    const found = new Array<string>(201)
    Object.defineProperty(found, 0, {
      get() { throw new Error("Item read before the list bound") },
    })
    expect(receive({ desk: "status", token, width: 390, found })).toBeUndefined()
  })

  it.each([undefined, 1])("requires string anchor text, received %s", (text) => {
    expect(receive({ ...draft, anchor: { ...anchor, text } })).toBeUndefined()
  })

  it.each(["x", "y", "w", "h"])("rejects missing and nonfinite %s in each rectangle", (field) => {
    for (const value of [undefined, NaN, Infinity, -Infinity]) {
      expect(receive({ ...draft, [field]: value })).toBeUndefined()
      expect(receive({ ...draft, view: { ...rect, [field]: value } })).toBeUndefined()
    }
  })

  it.each(["w", "h"])("clamps each %s independently in each rectangle", (field) => {
    const outer = { desk: "draft", width: draft.width, anchor, ...rect, view: rect }
    for (const [input, output] of [[-0.25, 0], [1.25, 1]]) {
      expect(receive({ ...draft, [field]: input })).toEqual({ ...outer, [field]: output })
      expect(receive({ ...draft, view: { ...rect, [field]: input } })).toEqual({
        ...outer, view: { ...rect, [field]: output },
      })
    }
  })
})
