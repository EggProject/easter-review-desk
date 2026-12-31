import { checkTargets, isKnownValue, sharedTargets } from "@easter-review-desk/submission-access/targets"
import { expect, it } from "@effect/vitest"

const available = sharedTargets([
  { sessionId: "s-2", issueKey: "TASK-10" },
  { sessionId: "s-10", issueKey: null },
  { sessionId: null, issueKey: "TASK-2" },
  { sessionId: "s-2", issueKey: "TASK-10" },
  { sessionId: "", issueKey: "" },
])

it("lists each non-empty target from shared records once in numeric order", () => {
  expect(available).toStrictEqual({
    sessions: [{ id: "s-2", folder: "" }, { id: "s-10", folder: "" }],
    issues: [{ key: "TASK-2", title: "" }, { key: "TASK-10", title: "" }],
  })
  for (const valid of [" ", "a", "s-2", "TASK-10"]) expect(isKnownValue(valid)).toBe(true)
  for (const invalid of ["", null, undefined, {}, [], false, 1]) expect(isKnownValue(invalid)).toBe(false)
})

it("accepts either or both shared targets, also when they come from different records", () => {
  expect(checkTargets({ sessionId: "s-2" }, available)).toBe("allowed")
  expect(checkTargets({ issueKey: "TASK-10" }, available)).toBe("allowed")
  expect(checkTargets({ sessionId: "s-10", issueKey: "TASK-2" }, available)).toBe("allowed")
  expect(checkTargets({}, sharedTargets([]))).toBe("allowed")
})

it("refuses unknown, removed and wrong-kind targets", () => {
  expect(checkTargets({ issueKey: "private" }, available)).toBe("forbidden")
  expect(checkTargets({ sessionId: "TASK-2" }, available)).toBe("forbidden")
  expect(checkTargets({ sessionId: "s-2" }, sharedTargets([]))).toBe("forbidden")
  expect(checkTargets({ sessionId: "S-2" }, available)).toBe("forbidden")
})

it("refuses the whole selection when either target is unavailable", () => {
  expect(checkTargets({ issueKey: "private", sessionId: "s-2" }, available)).toBe("forbidden")
  expect(checkTargets({ issueKey: "TASK-2", sessionId: "foreign" }, available)).toBe("forbidden")
})

it("preserves the Desk's ability to introduce labels and requires a target for reassignment", () => {
  expect(checkTargets({}, "desk")).toBe("allowed")
  expect(checkTargets({}, "assignment")).toBe("invalid")
  expect(checkTargets({ sessionId: "new" }, "desk")).toBe("allowed")
  expect(checkTargets({ issueKey: "new" }, "assignment")).toBe("allowed")
  for (const access of [available, "desk", "assignment"] as const) {
    expect(checkTargets({ issueKey: "" }, access)).toBe("invalid")
    expect(checkTargets({ sessionId: "", issueKey: "TASK-2" }, access)).toBe("invalid")
  }
})
