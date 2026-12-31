import { testTranslations } from "@easter-review-desk/i18n/testing"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { config } from "@easter-review-desk/review-state/config"
import { readFile } from "node:fs/promises"
import { describe, expect, it } from "@effect/vitest"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { inboxGroups, waitingCount } from "@easter-review-desk/review-state/lib/review-logic"
import { reviewShots, reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"

const fixtures = new URL("../../../../packages/test-kit/fixtures/prototype/", import.meta.url)

describe("initial server snapshot", () => {
  it("hydrates the queue and resolves media for the first two previews", async () => {
    const t = (await testTranslations("hu")).getFixedT(null, "web")
    const snapshot = await readFile(new URL("snapshot.json", fixtures), "utf8")
    const now = (await readFile(new URL("instant.txt", fixtures), "utf8")).trim()
    const event = decodeLiveEvent(`{"kind":"snapshot","state":${snapshot}}`)
    if (event.kind !== "snapshot") throw new Error("Expected a snapshot")

    const state = deskStateFromSnapshot(event.state, { name: "inbox" }, now)
    const queue = inboxGroups(state, { scope: "waiting-user", order: "oldest", groupBy: "issue" }, t)
      .flatMap((group) => group.reviews)
    expect(state.now).toBe(now)
    expect(state.screen).toEqual({ name: "inbox" })
    expect(state.sessions).toEqual(event.state.sessions)
    expect(waitingCount(state)).toBeGreaterThan(1)
    for (const review of queue.slice(0, 2)) {
      expect(review.question.length).toBeGreaterThan(0)
      const pictures = reviewThumbs(review, config.thumbnails.preview)
      const shots = reviewShots(review)
      expect(shots.length).toBeGreaterThan(0)
      const available = "sides" in review
        ? review.sides.reduce((sum, side) => sum + Math.min(side.shots.length, config.thumbnails.perSide), 0)
        : shots.length
      expect(pictures).toHaveLength(Math.min(available, config.thumbnails.preview))
      for (const picture of pictures.length ? pictures : shots) {
        expect(picture.src).toMatch(/^\/api\/media\/[^/]+$/u)
        const key = picture.src.slice(mediaPrefix.length)
        const body = await readFile(new URL(`media/${key}`, fixtures), "utf8")
        expect(body).toMatch(/^<svg /u)
      }
    }

    const sessionGroups = inboxGroups(state, { scope: "all", order: "oldest", groupBy: "session" }, t)
    expect(sessionGroups.map(({ label }) => label)).toEqual(sessionGroups.map(({ key }) => key))
  })

  it("renders a valid empty snapshot as an empty queue", async () => {
    const t = (await testTranslations("hu")).getFixedT(null, "web")
    const event = decodeLiveEvent('{"kind":"snapshot","state":{"sessions":[],"issues":[],"reviews":[],"decisions":[],"submissions":[]}}')
    if (event.kind !== "snapshot") throw new Error("Expected a snapshot")

    const state = deskStateFromSnapshot(event.state, { name: "inbox" }, new Date(0).toISOString())
    expect(state.screen).toEqual({ name: "inbox" })
    expect(waitingCount(state)).toBe(0)
    expect(inboxGroups(state, { scope: "waiting-user", order: "oldest", groupBy: "issue" }, t)).toEqual([])
  })

  it.each([
    ["malformed JSON", "{"],
    ["an unknown event kind", '{"kind":"unknown"}'],
    ["a missing snapshot collection", '{"kind":"snapshot","state":{"sessions":[],"issues":[],"reviews":[],"decisions":[]}}'],
    ["a session with an unsupported shape", '{"kind":"snapshot","state":{"sessions":[{"id":"work"}],"issues":[],"reviews":[],"decisions":[],"submissions":[]}}'],
  ])("rejects %s at the contract boundary", (_reason, input) => {
    expect(() => decodeLiveEvent(input)).toThrow()
  })
})
