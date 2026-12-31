import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { diffStats, sideParts, wordDiff } from "@easter-review-desk/review-state/lib/text-view"

function textAt(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined
  return Object.entries(value).find(([name]) => name === key)?.[1]
}

export function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

function textReviewTexts(snapshot: unknown): {
  before: string
  after: string
} {
  const reviews = textAt(snapshot, "reviews")
  if (!isArray(reviews)) throw new Error("the snapshot holds no reviews")
  const review = reviews.find((candidate) => {
    const id = textAt(candidate, "id")
    return id === "r-shipping-text"
  })
  if (review === undefined) throw new Error("r-shipping-text is missing")
  const before = textAt(textAt(review, "before"), "text")
  const after = textAt(textAt(review, "after"), "text")
  if (typeof before !== "string" || typeof after !== "string") {
    throw new Error("r-shipping-text holds no before and after text")
  }
  return { before, after }
}

const snapshotFile = new URL(
  "../../../../packages/test-kit/fixtures/prototype/snapshot.json",
  import.meta.url
)
const parsed: unknown = JSON.parse(readFileSync(snapshotFile, "utf8"))
const shipping = textReviewTexts(parsed)
const sampleDataFile = new URL(
  "../../../../docs/prototype/src/lib/sample-data.ts",
  import.meta.url
)
const sampleData = readFileSync(sampleDataFile, "utf8")

function restored(before: string, after: string) {
  const parts = wordDiff(before, after)
  const join = (side: "before" | "after") =>
    sideParts(parts, side)
      .map((part) => part.text)
      .join(" ")
  return { before: join("before"), after: join("after") }
}

describe("word diff", () => {
  it("takes the r-shipping-text texts from the prototype sample data", () => {
    expect(sampleData).toContain(shipping.before)
    expect(sampleData).toContain(shipping.after)
  })

  it("restores the r-shipping-text before side byte for byte", () => {
    expect(restored(shipping.before, shipping.after).before).toBe(
      shipping.before
    )
  })

  it("restores the r-shipping-text after side byte for byte", () => {
    expect(restored(shipping.before, shipping.after).after).toBe(shipping.after)
  })

  it("restores the one old phrase stays sample byte for byte", () => {
    expect(restored("one old phrase stays", "one new phrase stays").before).toBe(
      "one old phrase stays"
    )
  })

  it("restores the one new phrase stays sample byte for byte", () => {
    expect(restored("one old phrase stays", "one new phrase stays").after).toBe(
      "one new phrase stays"
    )
  })

  it("restores empty and identical pages byte for byte", () => {
    expect(wordDiff("", "")).toEqual([])
    expect(restored("", "")).toEqual({ before: "", after: "" })
    expect(restored(shipping.before, shipping.before)).toEqual({
      before: shipping.before,
      after: shipping.before,
    })
  })
})

describe("diff stats", () => {
  it("counts the words of the removed and added parts", () => {
    expect(diffStats(wordDiff("one two three", "four five"))).toEqual({
      removed: 3,
      added: 2,
    })
    expect(diffStats(wordDiff("same", "same"))).toEqual({
      removed: 0,
      added: 0,
    })
  })
})

describe("side parts", () => {
  const parts = wordDiff("one old phrase stays", "one new phrase stays")

  it("keeps the common and removed parts in order for the before side", () => {
    expect(sideParts(parts, "before")).toEqual([
      { type: "same", text: "one" },
      { type: "removed", text: "old" },
      { type: "same", text: "phrase stays" },
    ])
  })

  it("keeps the common and added parts in order for the after side", () => {
    expect(sideParts(parts, "after")).toEqual([
      { type: "same", text: "one" },
      { type: "added", text: "new" },
      { type: "same", text: "phrase stays" },
    ])
  })
})

it("recognizes snapshot arrays", () => {
  for (const value of [undefined, null, false, {}, ""]) expect(isArray(value)).toBe(false)
  expect(isArray([])).toBe(true)
  expect(isArray([1])).toBe(true)
})
