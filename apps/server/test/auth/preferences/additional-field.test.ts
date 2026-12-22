import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterAll, vi } from "vitest"
import { hasColumn } from "../../../src/storage/sql/columns.ts"
import { inBatchStore } from "../../reviews/batch/store.ts"
import { createAccount, openPreferencesServer, readPreferences } from "./server.ts"

vi.mock(import("@easter-review-desk/contract/http/preferences/fields"), async (load) => {
  const original = await load()
  const { Schema } = await import("effect")
  return { ...original, preferenceFields: { ...original.preferenceFields, language: Schema.Literals(["hu", "en"]) } }
})

afterAll(() => { vi.doUnmock("@easter-review-desk/contract/http/preferences/fields") })

it.live("derives storage and both read paths from an extra contract key and validates partial changes", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { auth, get, patch, url } = yield* openPreferencesServer(folder)
    const { session, key } = yield* createAccount(auth)
    expect(yield* hasColumn("user", "language")).toBe(true)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual({ theme: null, mode: null, language: null })
    const expected = { theme: "eggproject", mode: "light", language: "hu" }
    expect((yield* patch({ theme: expected.theme, mode: expected.mode }, session, url)).status).toBe(200)
    expect(yield* readPreferences(yield* patch({ language: "hu" }, session, url))).toStrictEqual(expected)
    expect((yield* patch({ language: "invalid" }, session, url)).status).toBe(400)
    for (const headers of [session, key]) expect(yield* readPreferences(yield* get(headers))).toStrictEqual(expected)
  })))
