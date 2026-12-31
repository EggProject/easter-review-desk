import { fixtureSettings } from "../../../../scripts/browser/fixture-settings.ts"
import { modulePath } from "@easter-review-desk/browser-inputs/browser-inputs"
import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { fixtureAssets } from "@easter-review-desk/browser-inputs/fixture-assets"

it.effect("requires both 390 px price pictures when the first marker starts at 768 px", () => Effect.sync(() => {
  const original = readFileSync(new URL("../../fixtures/prototype/snapshot.json", import.meta.url), "utf8")
  const snapshot = original.replace(/("markers": \[\s*\{\s*"id": "m-r-price-1"[^}]*"width": )390\b/,
    (_, prefix: string) => `${prefix}768`)
  expect(snapshot).not.toBe(original)

  const assets = fixtureAssets("image-pair", fixtureSettings.thumbnails, snapshot)
  const required = ["picture-2.svg", "picture-7.svg"].map((file) => `packages/test-kit/fixtures/prototype/media/${file}`)
  expect(required.filter((path) => !assets.includes(path))).toEqual([])
}))

const consumer = "packages/test-kit/ci/browser/fixture-assets.test.ts"

it.effect.each(["browser-inputs", "browser-harness", "test-fixtures", "planner-tests"])(
  "resolves the declared %s entry and refuses private subpaths", name => Effect.sync(() => {
    const prefix = "@easter-review-desk/" + name + "/"
    expect(modulePath(consumer, prefix + name)).toBe("packages/" + name + "/src/" + name + ".ts")
    expect(() => modulePath(consumer, prefix + "src/" + name)).toThrow("does not expose")
  }),
)
