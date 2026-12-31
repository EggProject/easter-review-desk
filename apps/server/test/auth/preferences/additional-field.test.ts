import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { afterAll, vi } from "vitest"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { inBatchStore } from "../../reviews/batch/store.ts"
import { createAccount, openPreferencesServer, readPreferences } from "./server.ts"

vi.mock(import("@easter-review-desk/http-contract/preferences/fields"), async (load) => {
  const original = await load()
  const { Schema } = await import("effect")
  return { ...original, preferenceFields: { ...original.preferenceFields, density: Schema.Literals(["compact", "comfortable"]) } }
})

afterAll(() => { vi.doUnmock("@easter-review-desk/http-contract/preferences/fields") })

it.live("uses a migrated contract key in both read paths and validates partial changes", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    expect(yield* hasColumn("user", "density")).toBe(false)
    yield* sql`ALTER TABLE "user" ADD COLUMN density TEXT`
    const { auth, get, patch, url } = yield* openPreferencesServer(folder)
    const { session, key } = yield* createAccount(auth)
    expect(yield* hasColumn("user", "density")).toBe(true)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual({ theme: null, mode: null, language: null, density: null })
    const chosen = { theme: "eggproject", mode: "light", language: "hu" }
    expect(yield* readPreferences(yield* patch(chosen, session, url))).toStrictEqual({ ...chosen, density: null })
    const expected = { ...chosen, density: "compact" }
    expect(yield* readPreferences(yield* patch({ density: expected.density }, session, url))).toStrictEqual(expected)
    expect((yield* patch({ density: "invalid" }, session, url)).status).toBe(400)
    for (const headers of [session, key]) expect(yield* readPreferences(yield* get(headers))).toStrictEqual(expected)
  })))
