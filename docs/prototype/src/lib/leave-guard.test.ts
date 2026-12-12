import { describe, expect, it } from "vitest"
import { combineReports, leaveResult } from "./leave-guard"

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
