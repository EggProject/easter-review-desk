import { describe, expect, it } from "vitest"
import { wordDiff } from "./review-logic"
import { diffStats, sideParts } from "./text-view"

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
