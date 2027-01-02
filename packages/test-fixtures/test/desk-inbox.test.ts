import { expect, it } from "@effect/vitest"
import { DeskSnapshot } from "@easter-review-desk/http-contract/events/events"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { inboxGroups } from "@easter-review-desk/review-state/lib/review-logic"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/review-state"
import { Schema } from "effect"
import { deskComparison } from "../src/browser/desk-samples.ts"
import { reviewExampleNow } from "../src/browser/review-decisions.ts"

it.each(["hu", "en"] as const)("filters the initial inbox by status and text in %s", async language => {
  const snapshot = Schema.decodeUnknownSync(DeskSnapshot)(deskComparison)
  const state = deskStateFromSnapshot(snapshot, { name: "inbox" }, reviewExampleNow)
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  function ids(scope: "waiting-user" | "waiting-agent", query = "") {
    return inboxGroups(state, { scope, query, kinds: [], order: "oldest", groupBy: "issue" }, translate)
      .flatMap(group => group.reviews.map(review => review.id))
  }
  expect(ids("waiting-user")).toEqual(["review-1", "review-2"])
  expect(ids("waiting-agent")).toEqual(["awaiting-update"])
  expect(ids("waiting-user", "CARD layout")).toEqual(["review-2"])
  expect(ids("waiting-agent", "CARD layout")).toEqual([])
})
