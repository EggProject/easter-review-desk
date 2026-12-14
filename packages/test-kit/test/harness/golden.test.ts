import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { assertGoldenHash } from "../../src/effect/golden-hash.ts"
import { assertGoldenJson } from "../../src/effect/golden-json.ts"

it.effect("compares recorded JSON and identifies the changed field", () =>
  Effect.gen(function* () {
    const text = yield* Effect.promise(() => readFile(new URL("../../fixtures/core/expected.json", import.meta.url), "utf8"))
    const expected: unknown = JSON.parse(text)
    const actual = { sample: { count: 2, label: "neutral" } }
    assertGoldenJson(actual, expected)
    expect(() => { assertGoldenJson({ sample: { ...actual.sample, count: 3 } }, expected) }).toThrow(/sample[\s\S]*count/)
  }))

it.effect("compares recorded binary hash and identifies both hashes", () =>
  Effect.gen(function* () {
    const bytes = yield* Effect.promise(() => readFile(new URL("../../fixtures/core/sample.bin", import.meta.url)))
    const expected = (yield* Effect.promise(() => readFile(new URL("../../fixtures/core/sample.sha256", import.meta.url), "utf8"))).trim()
    assertGoldenHash(bytes, expected)
    const changed = Buffer.from(bytes)
    changed[0] = (changed[0] ?? 0) ^ 1
    const actual = createHash("sha256").update(changed).digest("hex")
    expect(() => { assertGoldenHash(changed, expected) }).toThrow(expected)
    expect(() => { assertGoldenHash(changed, expected) }).toThrow(actual)
  }))
