import { describe, expect, it } from "vitest"
import { combineReports, focusToReturn, leaveResult } from "./leave-guard"

describe("leave guard", () => {
  it("leaves immediately when nothing is half-written", () => {
    expect(leaveResult([], "screen")).toBe("go")
    expect(leaveResult([null], "screen")).toBe("go")
    expect(leaveResult([], "window")).toBe("go")
  })
  it("asks for a draft and for a note", () => {
    expect(leaveResult(["draft"], "screen")).toBe("ask")
    expect(leaveResult([null, "note"], "screen")).toBe("ask")
  })
  it("closing a window over the screen asks for a draft and keeps a note", () => {
    expect(leaveResult(["note"], "window")).toBe("go")
    expect(leaveResult(["note", "draft"], "window")).toBe("ask")
  })
  it("combines no reports", () => {
    expect(combineReports([])).toBe("free")
  })
  it("combines a draft", () => {
    expect(combineReports(["draft"])).toBe("draft")
  })
  it("a note locks nothing", () => {
    expect(combineReports(["note"])).toBe("free")
    expect(combineReports(["note", "draft"])).toBe("draft")
  })
})

it("focusToReturn keeps the focused element, and falls back when a press outside moved the focus to the body", () => {
  const body = { name: "body" }
  const field = { name: "field" }
  const button = { name: "button" }
  expect(focusToReturn(button, body, field)).toBe(button)
  expect(focusToReturn(body, body, field)).toBe(field)
  expect(focusToReturn(null, body, field)).toBe(field)
  expect(focusToReturn(body, body, null)).toBeNull()
})
