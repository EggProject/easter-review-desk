import { describe, expect, it } from "vitest"
import { combineReports, focusToReturn, leaveResult } from "@easter-review-desk/review-state/lib/leave-guard"

describe("leave-guard", () => {
  it("combines draft and note reports into guard state", () => {
    expect(combineReports([])).toBe("free")
    expect(combineReports([null, "note"])).toBe("free")
    expect(combineReports(["note", "draft"])).toBe("draft")
    expect(combineReports(["draft"])).toBe("draft")
  })

  it("asks on screen change for any non-null report and on window close only for draft", () => {
    expect(leaveResult([], "screen")).toBe("go")
    expect(leaveResult([null], "screen")).toBe("go")
    expect(leaveResult(["note"], "screen")).toBe("ask")
    expect(leaveResult(["draft"], "screen")).toBe("ask")

    expect(leaveResult([], "window")).toBe("go")
    expect(leaveResult([null, "note"], "window")).toBe("go")
    expect(leaveResult(["draft"], "window")).toBe("ask")
    expect(leaveResult(["note", "draft"], "window")).toBe("ask")
  })

  it("returns active element unless it is null or body", () => {
    const body = { id: "body" }
    const button = { id: "button" }
    const input = { id: "input" }

    expect(focusToReturn(button, body, input)).toBe(button)
    expect(focusToReturn(body, body, input)).toBe(input)
    expect(focusToReturn(null, body, input)).toBe(input)
    expect(focusToReturn(null, body, null)).toBeNull()
  })
})
