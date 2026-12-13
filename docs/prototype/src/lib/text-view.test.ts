import { describe, expect, it } from "vitest"
import { wordDiff } from "./review-logic"
import { diffStats, markButtonPlace, sideParts } from "./text-view"

describe("text view helpers", () => {
  const parts = wordDiff("one old phrase stays", "one new phrase stays")

  it("counts words in removed and added parts", () => {
    expect(diffStats(wordDiff("one two three", "four five"))).toEqual({
      removed: 3,
      added: 2,
    })
    expect(diffStats(wordDiff("same", "same"))).toEqual({
      removed: 0,
      added: 0,
    })
  })

  it("keeps common and removed parts in order for the before side", () => {
    expect(sideParts(parts, "before")).toEqual([
      { type: "same", text: "one" },
      { type: "removed", text: "old" },
      { type: "same", text: "phrase stays" },
    ])
  })

  it("keeps common and added parts in order for the after side", () => {
    expect(sideParts(parts, "after")).toEqual([
      { type: "same", text: "one" },
      { type: "added", text: "new" },
      { type: "same", text: "phrase stays" },
    ])
  })
})

describe("mark button place", () => {
  const host = { left: 100, top: 200, width: 600 }

  it("centres the button over the selection, measured from the host", () => {
    expect(markButtonPlace({ left: 300, top: 260, width: 100 }, host)).toEqual({
      left: 250,
      top: 60,
    })
  })

  it("keeps the button inside the host at both edges", () => {
    expect(markButtonPlace({ left: 100, top: 260, width: 20 }, host).left).toBe(
      70
    )
    expect(markButtonPlace({ left: 690, top: 260, width: 10 }, host).left).toBe(
      530
    )
  })

  it("stays at the margin in a host narrower than two margins", () => {
    expect(
      markButtonPlace({ left: 0, top: 0, width: 10 }, { ...host, width: 100 })
        .left
    ).toBe(70)
  })
})
