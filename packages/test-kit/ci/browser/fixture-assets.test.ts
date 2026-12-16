import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { fixtureAssets } from "./fixture-assets.ts"

it.effect("requires both 390 px price pictures when the first marker starts at 768 px", () => Effect.sync(() => {
  const original = readFileSync(new URL("../../fixtures/prototype/snapshot.json", import.meta.url), "utf8")
  const snapshot = original.replace(/("markers": \[\s*\{\s*"id": "m-r-price-1"[^}]*"width": )390\b/,
    (_, prefix: string) => `${prefix}768`)
  expect(snapshot).not.toBe(original)

  const assets = fixtureAssets("image-pair", snapshot)
  const required = ["picture-2.svg", "picture-7.svg"].map((file) => `packages/test-kit/fixtures/prototype/media/${file}`)
  expect(required.filter((path) => !assets.includes(path))).toEqual([])
}))
