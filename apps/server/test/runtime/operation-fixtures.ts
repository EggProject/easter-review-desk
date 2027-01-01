import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { expect } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { releaseResponses } from "../storage/release-responses.ts"
import { testStore } from "../storage/test-store.ts"
import { releaseInputs, restoreRelease, uploadMarkedRounds } from "../storage/upgrade-fixture.ts"
import { changedResponses, markedText, upgradedPage } from "../storage/upgraded-reference.ts"
import { rows } from "../tasks/database.ts"
import { openTestPostgres } from "./postgres.ts"
import { launchServer } from "./process.ts"

export const replayRelease = Effect.gen(function* () {
  const folder = yield* tempFolder
  const { media, review, expected } = yield* releaseInputs
  const { page, text } = yield* Effect.scoped(Effect.gen(function* () {
    yield* restoreRelease(folder)
    return yield* uploadMarkedRounds(folder)
  }).pipe(Effect.provide(Layer.mergeAll(testStore(folder), MediaFinalizer.layer, ImageService.layer))))
  const database = yield* openTestPostgres(folder)
  const entry = new URL("../../dist/runtime/clock-entry.js", import.meta.url)
  const { url } = yield* launchServer(folder, database, entry, [String(Date.UTC(2026, 11, 23, 12))])
  let cookie: string | null = null
  const request = (path: string, init?: RequestInit) => Effect.promise(async (signal) => {
    const response = await fetch(new URL(path, url), { ...init, signal, redirect: "manual" })
    if (path === "/api/auth/sign-in/email" && response.ok) cookie = response.headers.get("set-cookie")?.split(";")[0] ?? null
    return response
  })
  const results = yield* releaseResponses({ request, url: url.origin }, review, media.submission, media.src)
  const responses = { ...expected.responses }
  for (const [name, preferences] of Object.entries(changedResponses)) {
    const original = responses[name]
    if (!original) throw new Error("Missing v0.61.0 response " + name)
    expect(original.body).toBe(JSON.stringify({ theme: "klasszikus", mode: preferences.mode, language: "en" }))
    responses[name] = { ...original, body: JSON.stringify(preferences) }
  }
  assertGoldenJson(results, { ...expected, responses })
  const session = Schema.decodeUnknownSync(Schema.NonEmptyString)(cookie)
  const retired = yield* request("/api/preferences", {
    method: "PATCH", headers: { cookie: session, origin: url.origin, "content-type": "application/json" },
    body: JSON.stringify({ theme: "klasszikus" }),
  })
  expect(retired.status).toBe(400)
  const read = (query: string, ...args: string[]) => Effect.promise(() => rows(folder, query, ...args))
  expect(yield* read('SELECT theme, mode, language FROM "user" WHERE email = $1', "classic@example.invalid"))
    .toStrictEqual([changedResponses.updated])
  expect(yield* read("SELECT session_id, issue_key FROM submission WHERE id = $1", media.submission))
    .toStrictEqual([{ session_id: "review-session", issue_key: "SHOP-101" }])
  expect(yield* read("SELECT migration_id FROM effect_sql_migrations ORDER BY migration_id"))
    .toStrictEqual(Array.from({ length: 16 }, (_, index) => ({ migration_id: index + 1 })))
  for (const [id, item] of [[page, upgradedPage], [text, markedText]] as const) {
    const markers = yield* read("SELECT content::jsonb -> 'markers' AS markers FROM review_intake WHERE review_id = $1", id)
    expect(markers).toStrictEqual([{ markers: item.markers }])
  }
})
