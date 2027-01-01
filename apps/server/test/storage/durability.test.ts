import { storage } from "../../src/settings.ts"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, FileSystem, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { saveMedia } from "@easter-review-desk/storage/media"
import { bytes, decision, item, prepare, withStore } from "./fixtures.ts"

it.effect("preserves old item, decision and media after one year", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const originalItem = Schema.decodeUnknownSync(Review)(item)
  const originalDecision = Schema.decodeUnknownSync(Decision)(decision)
  const path = yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* prepare
    yield* sql`INSERT INTO fixture_decisions VALUES (${originalDecision.id}, ${JSON.stringify(originalDecision)})`
    return yield* saveMedia(folder, bytes, (media) => sql`INSERT INTO fixture_items VALUES (${originalItem.id}, ${JSON.stringify(originalItem)}, ${media})`.pipe(Effect.as(media)))
  }))
  const before = yield* Clock.currentTimeMillis
  yield* TestClock.adjust("365 days")
  expect((yield* Clock.currentTimeMillis) - before).toBe(365 * 24 * 60 * 60 * 1000)
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    const items = yield* sql<{ body: string }>`SELECT body FROM fixture_items`
    const decisions = yield* sql<{ body: string }>`SELECT body FROM fixture_decisions`
    const storedItem = items[0]
    const storedDecision = decisions[0]
    if (storedItem === undefined || storedDecision === undefined) throw new Error("Stored item or decision is missing")
    const loadedItem = Schema.decodeUnknownSync(Review)(JSON.parse(storedItem.body))
    const loadedDecision = Schema.decodeUnknownSync(Decision)(JSON.parse(storedDecision.body))
    expect(loadedItem.id).toBe(originalItem.id)
    expect(loadedDecision.id).toBe(originalDecision.id)
    expect(loadedDecision.note).toBe(originalDecision.note)
    expect(createHash("sha256").update(yield* fs.readFile(join(folder, storage.media, path))).digest("hex")).toBe(createHash("sha256").update(bytes).digest("hex"))
  }))
})))
