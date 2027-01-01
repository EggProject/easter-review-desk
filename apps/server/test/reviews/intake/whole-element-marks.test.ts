import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations, startup } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { withStore } from "../../storage/fixtures.ts"
import { runLegacyTwelfth, snapshot } from "../../storage/migration-fixtures.ts"
import { restoreRecords } from "../../storage/release-records.ts"
import { releaseInputs, uploadMarkedRounds } from "../../storage/upgrade-fixture.ts"
import { issuedChecksums, markedPage, markedText, pending, upgradedPage } from "../../storage/upgraded-reference.ts"
import { inIntakeStore } from "./store.ts"

const page = markedPage.markers.map(mark => ({ ...mark, extra: "retained" }))
const rounds = [
  { id: "page", content: { ...markedPage, extra: 42, markers: page } },
  { id: "text", content: { ...markedText, markers: markedText.markers.map(mark => ({ ...mark, extra: "retained" })) } },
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
    expect(yield* sql`SELECT review_id FROM review_intake WHERE content LIKE '%"anchor"%' ORDER BY review_id`)
      .toStrictEqual([{ review_id: "page" }, { review_id: "text" }])
    const [marked, ...others] = rounds
    expect(yield* migrate(migrations.slice(0, 12))).toStrictEqual([[12, "whole-element-marks"]])
    const upgraded = yield* readContents
    expect(upgraded).toStrictEqual([
      { ...marked, content: { ...marked?.content, markers: [{ ...page[0], w: 1, h: 1 }, page[1]] } }, ...others,
    ])
    expect(yield* migrate(migrations)).toStrictEqual(pending.slice(1))
    expect(yield* migrate(migrations)).toStrictEqual([])
    expect(yield* readContents).toStrictEqual(upgraded)
  }), migrations.slice(0, 11)))

it.effect.each([11, 12])("shares the mark update and checksum transaction only after eleven adopted steps, prefix=%i",
  prefix => Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* withStore(folder, Effect.gen(function* () {
      const { records } = yield* releaseInputs
      yield* restoreRecords(records)
      const sql = yield* SqlClient.SqlClient
      const { page, text } = yield* uploadMarkedRounds(folder)
      if (prefix === 12) yield* runLegacyTwelfth
      const versions = sql`SELECT review_id, xmin::text AS written FROM review_intake ORDER BY review_id, n`
      const before = yield* versions
      expect(yield* migrate(migrations, startup)).toStrictEqual(pending.slice(prefix - 11))
      const [step] = yield* sql`SELECT checksum, xmin::text AS written FROM effect_sql_migrations WHERE migration_id = 12`
      expect(step?.checksum).toBe(prefix === 11 ? issuedChecksums[0] : null)
      expect(yield* versions).toStrictEqual(before.map(row => row.review_id === page && prefix === 11
        ? { ...row, written: step?.written } : row))
      const contents = yield* readContents
      expect(contents.find(row => row.id === page)?.content).toStrictEqual(upgradedPage)
      expect(contents.find(row => row.id === text)?.content).toStrictEqual(markedText)
      expect(yield* sql`SELECT adopted FROM desk_migration_history`).toStrictEqual([{ adopted: prefix }])
      return { snapshot: yield* snapshot, versions: yield* versions }
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      expect(yield* snapshot).toStrictEqual(saved.snapshot)
      const sql = yield* SqlClient.SqlClient
      expect(yield* sql`SELECT review_id, xmin::text AS written FROM review_intake ORDER BY review_id, n`).toStrictEqual(saved.versions)
    }))
  }))
