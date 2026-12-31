import { testTranslations } from "@easter-review-desk/i18n/testing"
import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { groupReviews, kindLabel, statusLabel, waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"

it("uses the exact issue key alone when the group has no issue title", async () => {
  const t = (await testTranslations("hu")).getFixedT(null, "web")
  const fixture = new URL("../../../../packages/test-kit/fixtures/prototype/snapshot.json", import.meta.url)
  const snapshot = await readFile(fixture, "utf8")
  const event = decodeLiveEvent(`{"kind":"snapshot","state":${snapshot}}`)
  if (event.kind !== "snapshot") throw new Error("Expected a snapshot")

  const state = deskStateFromSnapshot(event.state, { name: "inbox" }, "2026-12-09T19:30:00Z")
  const reviews = state.reviews.filter(({ issueKey }) => issueKey === "SHOP-101")
  const labels = (issues: typeof state.issues) =>
    groupReviews(reviews, "issue", { ...state, issues }, t).map(({ label }) => label)

  expect(labels(state.issues)).toEqual(["SHOP-101 Termékkártya és terméklista"])
  expect(labels([])).toEqual(["SHOP-101"])
  expect(labels([{ key: "SHOP-101", title: "" }])).toEqual(["SHOP-101"])
})

it("follows the active language for review labels and singular and plural waiting times", async () => {
  const translations = await testTranslations("hu")
  const t = translations.getFixedT(null, "web")
  const labels = () => [
    kindLabel("batch", t),
    statusLabel("waiting-user", t),
    ...[0, 1, 2, 60, 61, 120, 122, 1440, 2880].map(minutes =>
      waitingLabel(new Date(0).toISOString(), new Date(minutes * 60_000).toISOString(), t)
    ),
  ]
  expect(labels()).toEqual([
    "Sorozat", "Rád vár", "most", "1 perce", "2 perce", "1 órája",
    "1 óra 1 perce", "2 órája", "2 óra 2 perce", "1 napja", "2 napja",
  ])
  await translations.changeLanguage("en")
  expect(labels()).toEqual([
    "Batch", "Waiting for you", "now", "1 minute ago", "2 minutes ago", "1 hour ago",
    "1 hr 1 min ago", "2 hours ago", "2 hr 2 min ago", "1 day ago", "2 days ago",
  ])
})
