import { readFile } from "node:fs/promises"
import { testTranslations } from "@easter-review-desk/i18n/testing"
import { describe, expect, it } from "@effect/vitest"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState } from "@easter-review-desk/review-state/lib/types"
import { searchAll } from "@easter-review-desk/desk-navigation/lib/search/search-all"

const fixtures = new URL("../../../../../packages/test-kit/fixtures/prototype/", import.meta.url)

async function prototypeState(): Promise<DeskState> {
  const snapshot = await readFile(new URL("snapshot.json", fixtures), "utf8")
  const now = (await readFile(new URL("instant.txt", fixtures), "utf8")).trim()
  const event = decodeLiveEvent(`{"kind":"snapshot","state":${snapshot}}`)
  if (event.kind !== "snapshot") throw new Error("Expected a snapshot")
  return deskStateFromSnapshot(event.state, { name: "inbox" }, now)
}

const ids = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

describe("search over items and decisions", () => {
  it("finds an item and an earlier decision for a query typed without accents", async () => {
    const t = (await testTranslations("hu")).getFixedT(null, "web")
    const state = await prototypeState()
    const found = searchAll(state, "nyil", t)
    expect(ids(found.reviews)).toContain("r-carousel")
    expect(ids(found.decisions)).toContain("D-0008")
    expect(searchAll(state, "NYÍL", t)).toEqual(found)
  })

  it("matches the accented word Ár for ar and for AR", async () => {
    const t = (await testTranslations("hu")).getFixedT(null, "web")
    const state = await prototypeState()
    const titled = { ...state, reviews: state.reviews.filter(({ id }) => id === "r-price-size") }
    for (const query of ["ar", "AR", "Ár"]) {
      expect(ids(searchAll(titled, query, t).reviews)).toEqual(["r-price-size"])
    }
  })

  it("searches the tags of an item and the note of a decision", async () => {
    const t = (await testTranslations("hu")).getFixedT(null, "web")
    const state = await prototypeState()
    expect(ids(searchAll(state, "mobil", t).reviews)).toContain("r-menu")
    expect(ids(searchAll(state, "magasságot foglal", t).decisions)).toEqual(["D-0008"])
  })

  it("returns nothing for a blank query and for text that is absent", async () => {
    const t = (await testTranslations("hu")).getFixedT(null, "web")
    const state = await prototypeState()
    expect(searchAll(state, "", t)).toEqual({ reviews: [], decisions: [] })
    expect(searchAll(state, "   ", t)).toEqual({ reviews: [], decisions: [] })
    expect(searchAll(state, "ez a szöveg sehol sincs", t)).toEqual({ reviews: [], decisions: [] })
  })
})
