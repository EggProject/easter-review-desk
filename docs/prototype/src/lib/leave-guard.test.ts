import { describe, expect, it } from "vitest"
import { combineReports, focusToReturn, leaveResult } from "./leave-guard"

describe("leave guard", () => {
  it("leaves immediately when free", () => {
    expect(leaveResult("free")).toBe("go")
  })
  it("asks for a draft", () => {
    expect(leaveResult("draft")).toBe("ask")
  })
  it("combines no reports", () => {
    expect(combineReports([])).toBe("free")
  })
  it("combines a draft", () => {
    expect(combineReports(["draft"])).toBe("draft")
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
