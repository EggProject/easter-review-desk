import { describe, expect, it } from "vitest"
import { combineReports, leaveResult } from "./leave-guard"

describe("leave guard", () => {
  it("leaves immediately when free", () => {
    expect(leaveResult("free")).toBe("go")
  })
  it("asks for a draft", () => {
    expect(leaveResult("draft")).toBe("ask")
  })
  it("waits for saving", () => {
    expect(leaveResult("saving")).toBe("wait")
  })
  it("combines no reports", () => {
    expect(combineReports([])).toBe("free")
  })
  it("combines a draft", () => {
    expect(combineReports(["draft"])).toBe("draft")
  })
  it("gives saving priority over a draft", () => {
    expect(combineReports(["draft", "saving"])).toBe("saving")
  })
})
