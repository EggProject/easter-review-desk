import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { deskStateFromSnapshot } from "./desk-snapshot"
import { groupReviews } from "./review-logic"
import { decodeLiveEvent } from "./snapshot-stream"

it("uses the exact issue key alone when the group has no issue title", async () => {
  const fixture = new URL("../../../../packages/test-kit/fixtures/prototype/snapshot.json", import.meta.url)
  const snapshot = await readFile(fixture, "utf8")
  const event = decodeLiveEvent(`{"kind":"snapshot","state":${snapshot}}`)
  if (event.kind !== "snapshot") throw new Error("Expected a snapshot")

  const state = deskStateFromSnapshot(event.state, "", "2026-12-09T19:30:00Z")
  const reviews = state.reviews.filter(({ issueKey }) => issueKey === "SHOP-101")
  const labels = (issues: typeof state.issues) =>
    groupReviews(reviews, "issue", { ...state, issues }).map(({ label }) => label)

  expect(labels(state.issues)).toEqual(["SHOP-101 Termékkártya és terméklista"])
  expect(labels([])).toEqual(["SHOP-101"])
  expect(labels([{ key: "SHOP-101", title: "" }])).toEqual(["SHOP-101"])
})
