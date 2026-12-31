import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Round } from "@easter-review-desk/domain-schemas/review"
import { Session } from "@easter-review-desk/domain-schemas/session"

it.effect("preserves consecutive rounds and their optional decisions", () => Effect.sync(() => {
  const rounds = [{ n: 1, at: "first", summary: "First", outcome: "rejected", note: "Revise" }, { n: 2, at: "second", summary: "Second" }]
  const schema = Schema.Array(Round)
  expect(Schema.encodeSync(schema)(Schema.decodeUnknownSync(schema)(rounds))).toStrictEqual(rounds)
}))
it.effect("preserves exactly the session golden keys", () => Effect.sync(() => {
  const sample = { id: "s-w27", folder: "/tmp/review-worker-27" }
  const encoded = Schema.encodeSync(Session)(Schema.decodeUnknownSync(Session)(sample))
  expect(encoded).toStrictEqual(sample)
  expect(Object.keys(encoded)).toStrictEqual(["id", "folder"])
  expect(() => Schema.decodeUnknownSync(Session)({ ...sample, extra: "unexpected" })).toThrow()
}))
