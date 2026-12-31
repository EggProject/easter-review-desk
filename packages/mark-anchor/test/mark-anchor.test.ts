import { afterEach, expect, it, vi } from "vitest"
import { anchorCore } from "@easter-review-desk/mark-anchor/anchor"
import { markAnchors } from "@easter-review-desk/mark-anchor/mark-anchor"

afterEach(() => { vi.unstubAllGlobals() })

it("resolves the current element afresh and refuses ambiguous, hidden and invalid targets", () => {
  const layer = { contains: (element: unknown) => element === layer }
  const first = { getClientRects: () => [{}] }
  const replacement = { ...first }
  const querySelectorAll = vi.fn<() => unknown[]>()
    .mockReturnValueOnce([first])
    .mockReturnValueOnce([replacement])
    .mockReturnValueOnce([first, replacement])
    .mockReturnValueOnce([{ getClientRects: () => [] }])
    .mockReturnValueOnce([layer])
    .mockReturnValueOnce([])
    .mockImplementationOnce(() => { throw new SyntaxError("Invalid selector") })
  vi.stubGlobal("document", { createElement: () => layer, querySelectorAll })
  const { find } = markAnchors(anchorCore(), document.createElement("desk-marks-layer"))
  expect(find("#item")).toBe(first)
  expect(find("#item")).toBe(replacement)
  expect(find("#item")).toBeNull()
  expect(find("#hidden")).toBeNull()
  expect(find("desk-marks-layer")).toBeNull()
  expect(find("#missing")).toBeNull()
  expect(find("[")).toBeNull()
})
