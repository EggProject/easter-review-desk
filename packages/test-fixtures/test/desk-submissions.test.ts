import { expect, it } from "@effect/vitest"
import { submissionGroups } from "@easter-review-desk/review-state/lib/submission-view"
import { deskComparison } from "../src/browser/desk-samples.ts"

it("moves the chosen submission to its target without changing the others", () => {
  const { assigned, unassigned } = submissionGroups(deskComparison.submissions)
  expect(unassigned.map(item => item.id)).toEqual(["cart"])
  expect(assigned.map(item => item.id)).toEqual(["address"])
  const moved = deskComparison.submissions.map(item => item.id === "cart" ? { ...item, issueKey: "SHOP-101" } : item)
  expect(submissionGroups(moved).assigned.map(item => item.id)).toEqual(["cart", "address"])
  expect(submissionGroups(moved).unassigned).toEqual([])
})
