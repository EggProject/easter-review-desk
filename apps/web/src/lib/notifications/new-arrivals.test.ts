import { describe, expect, it } from "vitest"
import type { Review } from "../types"
import { observeWaitingArrivals } from "./new-arrivals"

function review(id: string, status: Review["status"]): Review {
  return {
    id,
    title: `Tétel ${id}`,
    question: "Kérdés?",
    issueKey: "DESK",
    sessionId: "worker-27",
    page: "Oldal",
    tags: [],
    status,
    createdAt: "2026-12-15T10:00:00.000Z",
    rounds: [],
    options: [],
    markers: [],
    comments: [],
    kind: "text",
    before: { label: "Előtte", text: "Régi" },
    after: { label: "Utána", text: "Új" },
  }
}

describe("observeWaitingArrivals", () => {
  it("treats reviews from the loaded state as seen, not as arrivals", () => {
    const seen = new Set(["first"])
    expect(observeWaitingArrivals(seen, [review("first", "waiting-user")])).toEqual([])
  })

  it("returns a new waiting review once and remembers it", () => {
    const seen = new Set<string>()
    const arrived = review("first", "waiting-user")
    expect(observeWaitingArrivals(seen, [arrived])).toEqual([arrived])
    expect(observeWaitingArrivals(seen, [arrived])).toEqual([])
    expect([...seen]).toEqual(["first"])
  })

  it("remembers new reviews that are not waiting without announcing them later", () => {
    const seen = new Set<string>()
    expect(observeWaitingArrivals(seen, [review("first", "waiting-agent")])).toEqual([])
    expect(observeWaitingArrivals(seen, [review("first", "waiting-user")])).toEqual([])
  })

  it("ignores an existing review that becomes waiting again", () => {
    const seen = new Set(["first"])
    expect(observeWaitingArrivals(seen, [review("first", "waiting-agent"), review("first", "waiting-user")])).toEqual([])
  })

  it("returns every new waiting review in order", () => {
    const seen = new Set<string>()
    const first = review("first", "waiting-user")
    const decided = review("second", "decided")
    const third = review("third", "waiting-user")
    expect(observeWaitingArrivals(seen, [first, decided, third])).toEqual([first, third])
    expect([...seen]).toEqual(["first", "second", "third"])
  })
})
