import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { inIntakeStore } from "./store.ts"

const zero = { x: 0, y: 0, w: 0, h: 0 }
const area = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 }
const common = { author: "agent", note: "Check this.", extra: "retained" }
const anchor = { selector: "#pay", text: "" }
const page = [{ ...common, ...zero, n: 1, anchor }, { ...common, ...area, n: 2, anchor }]
const quote = { ...common, ...zero, n: 1, passage: { side: "after", start: 0, end: 6, quote: "anchor" } }
const rounds = [
  { id: "page", content: { ...textItem, kind: "html", extra: 42, markers: page } },
  { id: "text", content: { ...textItem, markers: [quote] } },
  { id: "unmarked", content: { ...textItem, note: '"anchor"' } },
]

const readContents = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`SELECT review_id AS id, content FROM review_intake ORDER BY review_id`
  return Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
    id: Schema.String, content: Schema.fromJsonString(Schema.Unknown),
  })))(rows)
})

it.effect("gives a stored element mark without an area the whole element once at migration 12", () =>
  inIntakeStore(() => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    for (const { id, content } of rounds) {
      yield* sql`INSERT INTO review_identity (id) VALUES (${id})`
      yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES (${id}, 1, '2026-01-01T00:00:00.000Z', '')`
      yield* sql`INSERT INTO review_intake (review_id, n, page, content, media)
        VALUES (${id}, 1, '', ${JSON.stringify(content)}, '{"files":[],"pictures":[]}')`
    }
    const [marked, ...others] = rounds
    expect(yield* migrate(migrations.slice(0, 12))).toStrictEqual([[12, "whole-element-marks"]])
    const upgraded = yield* readContents
    expect(upgraded).toStrictEqual([
      { ...marked, content: { ...marked?.content, markers: [{ ...page[0], w: 1, h: 1 }, page[1]] } }, ...others,
    ])
    expect(yield* migrate(migrations)).toStrictEqual([[13, "better-auth"], [14, "login-attempts"]])
    expect(yield* migrate(migrations)).toStrictEqual([])
    expect(yield* readContents).toStrictEqual(upgraded)
  }), migrations.slice(0, 11)))
