import { randomUUID } from "node:crypto"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber } from "effect"
import { SqlClient } from "effect/sql"
import { openFrames } from "../../events/frames.ts"
import { type SnapshotBoundary, withSnapshotBoundary } from "../../events/snapshot-boundary.ts"
import { inBatchStore, openBatchStore } from "../../reviews/batch/store.ts"
import { cartSubmission } from "../../submissions/cart.ts"
import { savedRecord, write } from "../../submissions/requests.ts"
import { createAccount, openPreferencesServer, readPreferences } from "./server.ts"

const defaults = { theme: null, mode: null, language: null }
const saved = { theme: "eggproject", mode: "dark", language: "en" }
const extension = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"

it.live("keeps partial updates through a server and database restart", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const secret = randomUUID()
  const session = yield* openBatchStore(folder, Effect.gen(function* () {
    const { auth, get, patch, url } = yield* openPreferencesServer(folder, secret)
    const { session } = yield* createAccount(auth)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual(defaults)
    const themeOnly = { ...defaults, theme: saved.theme }
    expect(yield* readPreferences(yield* patch({ theme: saved.theme }, session, url))).toStrictEqual(themeOnly)
    const appearance = { ...themeOnly, mode: saved.mode }
    expect(yield* readPreferences(yield* patch({ mode: saved.mode }, session, url))).toStrictEqual(appearance)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual(appearance)
    for (const language of ["hu", "en"]) {
      const expected = { ...appearance, language }
      expect(yield* readPreferences(yield* patch({ language }, session, url))).toStrictEqual(expected)
      expect(yield* readPreferences(yield* get(session))).toStrictEqual(expected)
    }
    return session
  }))
  yield* openBatchStore(folder, Effect.gen(function* () {
    const { get, patch, url } = yield* openPreferencesServer(folder, secret)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual(saved)
    const themed = { ...saved, theme: "eggproject" }
    expect(yield* readPreferences(yield* patch({ theme: themed.theme }, session, url))).toStrictEqual(themed)
    const light = { ...themed, mode: "light" }
    expect(yield* readPreferences(yield* patch({ mode: light.mode }, session, url))).toStrictEqual(light)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual(light)
  }))
})))

it.live("rejects malformed or untrusted writes without changing preferences or publishing events", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { auth, get, patch, request, url, authenticated } = yield* openPreferencesServer(folder)
    const { session, key } = yield* createAccount(auth)
    const other = yield* createAccount(auth)
    const first = yield* openFrames(authenticated(session))
    const second = yield* openFrames(authenticated(other.key))
    for (const next of [first, second]) expect((yield* next).kind).toBe("snapshot")
    const appearance = { theme: saved.theme, mode: saved.mode }
    expect(yield* readPreferences(yield* patch(appearance, session, url))).toStrictEqual({ ...appearance, language: null })
    for (const next of [first, second]) expect(yield* next).toStrictEqual({ kind: "preferences" })
    expect(yield* readPreferences(yield* patch({ language: saved.language }, session, url))).toStrictEqual(saved)
    for (const next of [first, second]) expect(yield* next).toStrictEqual({ kind: "preferences" })
    for (const invalid of [
      "{", {}, { theme: "nincs-ilyen" }, { theme: "" }, { theme: 1 }, { theme: null },
      ...["de", "", 1, false, {}, ["en"], null].map(language => ({ language })),
      { language: "de", mode: "light" },
      { mode: "auto" }, { theme: "klasszikus" }, { theme: "eggproject", x: 1 }, { mode: "light", theme: "nincs-ilyen" },
    ]) {
      expect((yield* patch(invalid, session, url)).status).toBe(400)
      expect(yield* readPreferences(yield* get(session))).toStrictEqual(saved)
    }
    const change = { theme: "eggproject" }
    expect((yield* get()).status).toBe(401)
    expect((yield* patch(change, {}, url)).status).toBe(401)
    expect((yield* patch(change, session, "https://foreign.invalid")).status).toBe(403)
    expect((yield* patch(change, key)).status).toBe(401)
    expect((yield* patch(change, key, extension)).status).toBe(403)
    expect((yield* patch(change, { ...session, ...key }, url)).status).toBe(401)
    const direct = yield* request("/api/auth/update-user", {
      method: "POST", headers: { ...session, origin: url, "content-type": "application/json" }, body: JSON.stringify(change),
    })
    expect(direct.ok).toBe(false)
    expect(yield* readPreferences(yield* get(session))).toStrictEqual(saved)
    // The following submission bounds both streams without a timer.
    const submission = yield* savedRecord(yield* write(authenticated(key), "POST", "", yield* Effect.promise(cartSubmission)))
    for (const next of [first, second]) expect(yield* next).toStrictEqual({ kind: "submission", submission })
  })))

it.live("reads the key owner's preferences, rejects bad keys and hides unregistered themes", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { auth, get, patch, url } = yield* openPreferencesServer(folder)
    const first = yield* createAccount(auth)
    const second = yield* createAccount(auth)
    expect(yield* readPreferences(yield* patch(saved, first.session, url))).toStrictEqual(saved)
    for (const headers of [first.session, first.key]) {
      expect(yield* readPreferences(yield* get(headers))).toStrictEqual(saved)
    }
    for (const headers of [second.session, second.key]) {
      expect(yield* readPreferences(yield* get(headers))).toStrictEqual(defaults)
    }
    expect(yield* readPreferences(yield* get({ ...first.session, ...second.key, origin: extension }))).toStrictEqual(defaults)
    expect((yield* get({ "x-api-key": "invalid" })).status).toBe(401)
    yield* Effect.promise(() => auth.api.deleteApiKey({ headers: new Headers(second.session), body: { keyId: second.keyId } }))
    expect((yield* get(second.key)).status).toBe(401)
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE "user" SET theme = 'removed' WHERE id = ${first.id}`
    for (const headers of [first.session, first.key]) {
      expect(yield* readPreferences(yield* get(headers))).toStrictEqual({ ...saved, theme: null })
    }
  })))

const openWaitingPreferences = Effect.fnUntraced(function* (folder: string, boundary: SnapshotBoundary) {
  const commitEntered = yield* Deferred.make<undefined>()
  const { auth, get, patch, url, authenticated } = yield* openPreferencesServer(folder, randomUUID(), undefined, {
    snapshotClient: boundary.client,
    onPreferencesCommit: () => Deferred.succeed(commitEntered, undefined).pipe(Effect.asVoid),
  })
  const { session, key } = yield* createAccount(auth)
  const streaming = yield* Effect.forkChild(openFrames(authenticated(session)))
  yield* boundary.snapshotStarted
  return { auth, get, patch, url, authenticated, commitEntered, session, key, streaming }
})

it.live("commits a valid preferences update behind the snapshot boundary and publishes once in order", () =>
  inBatchStore((folder) => withSnapshotBoundary((boundary) => Effect.gen(function* () {
    const { get, patch, url, authenticated, commitEntered, session, streaming } = yield* openWaitingPreferences(folder, boundary)
    const invalid = yield* patch({ theme: "klasszikus" }, session, url)
    expect(invalid.status).toBe(400)
    expect(yield* Deferred.isDone(commitEntered)).toBe(false)
    const patching = yield* Effect.forkChild(patch({ theme: "eggproject" }, session, url))
    yield* Deferred.await(commitEntered)
    expect(patching.pollUnsafe()).toBeUndefined()
    expect(yield* readPreferences(yield* get(session))).toStrictEqual(defaults)
    yield* boundary.release
    const next = yield* Fiber.join(streaming)
    expect(yield* readPreferences(yield* Fiber.join(patching))).toStrictEqual({ ...defaults, theme: "eggproject" })
    expect((yield* next).kind).toBe("snapshot")
    expect(yield* next).toStrictEqual({ kind: "preferences" })
    const submission = yield* savedRecord(yield* write(
      authenticated(session), "POST", "", yield* Effect.promise(cartSubmission),
    ))
    expect(yield* next).toStrictEqual({ kind: "submission", submission })
  }))))

it.live("rejects a preferences write whose session ends before the snapshot boundary releases with 401 and no change or event", () =>
  inBatchStore((folder) => withSnapshotBoundary((boundary) => Effect.gen(function* () {
    const { auth, get, patch, url, authenticated, commitEntered, session, key, streaming } = yield* openWaitingPreferences(folder, boundary)
    const patching = yield* Effect.forkChild(patch({ theme: "eggproject" }, session, url))
    yield* Deferred.await(commitEntered)
    yield* Effect.promise(() => auth.api.signOut({ headers: new Headers(session), body: {} }))
    yield* boundary.release
    const response = yield* Fiber.join(patching)
    expect(response.status).toBe(401)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(yield* readPreferences(yield* get(key))).toStrictEqual(defaults)
    const next = yield* Fiber.join(streaming)
    expect((yield* next).kind).toBe("snapshot")
    const submission = yield* savedRecord(yield* write(
      authenticated(key), "POST", "", yield* Effect.promise(cartSubmission),
    ))
    expect(yield* next).toStrictEqual({ kind: "submission", submission })
  }))))

it.live("retries a refused row lock and publishes only the committed change", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { auth, get, patch, url, authenticated } = yield* openPreferencesServer(folder)
    const { session, key } = yield* createAccount(auth)
    const next = yield* openFrames(authenticated(session))
    expect((yield* next).kind).toBe("snapshot")
    const sql = yield* SqlClient.SqlClient
    // Sequence increments survive rollback. Light succeeds after a wait, dark remains blocked.
    yield* sql`CREATE TEMPORARY SEQUENCE preference_writes`
    yield* sql`CREATE FUNCTION refuse_first_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF nextval('preference_writes') = 1 OR NEW.mode = 'dark' THEN
          RAISE EXCEPTION 'Busy account' USING ERRCODE = '55P03';
        END IF;
        RETURN NEW;
      END
    $$`
    yield* sql`CREATE TRIGGER refuse_first_write BEFORE UPDATE OF mode ON "user"
      FOR EACH ROW EXECUTE FUNCTION refuse_first_write()`
    const light = { ...defaults, mode: "light" }
    expect(yield* readPreferences(yield* patch({ mode: "light" }, session, url))).toStrictEqual(light)
    expect(yield* readPreferences(yield* get(key))).toStrictEqual(light)
    expect(yield* sql`SELECT last_value::integer AS attempts FROM preference_writes`).toStrictEqual([{ attempts: 2 }])
    expect(yield* next).toStrictEqual({ kind: "preferences" })
    const blocked = yield* patch({ mode: "dark" }, session, url)
    expect(blocked.status).toBe(500)
    expect(blocked.headers.get("cache-control")).toBe("no-store")
    expect(yield* sql`SELECT last_value::integer AS attempts FROM preference_writes`).toStrictEqual([{ attempts: 4 }])
    expect(yield* readPreferences(yield* get(key))).toStrictEqual(light)
    const submission = yield* savedRecord(yield* write(
      authenticated(key), "POST", "", yield* Effect.promise(cartSubmission),
    ))
    expect(yield* next).toStrictEqual({ kind: "submission", submission })
  })))

it.live("answers 500 when the database rejects a preferences write and keeps the stream and lock usable", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { auth, get, patch, url, authenticated } = yield* openPreferencesServer(folder)
    const { session, key } = yield* createAccount(auth)
    const next = yield* openFrames(authenticated(session))
    expect((yield* next).kind).toBe("snapshot")
    const sql = yield* SqlClient.SqlClient
    yield* Effect.acquireUseRelease(
      sql`ALTER TABLE "user" ADD CONSTRAINT "user_mode_not_light" CHECK (mode <> 'light')`,
      () => Effect.gen(function* () {
        const failure = yield* patch({ mode: "light" }, session, url)
        expect(failure.status).toBe(500)
        expect(failure.headers.get("cache-control")).toBe("no-store")
        expect(yield* Effect.promise(() => failure.text())).toBe("")
        expect(yield* readPreferences(yield* get(session))).toStrictEqual(defaults)
        const submission = yield* savedRecord(yield* write(
          authenticated(key), "POST", "", yield* Effect.promise(cartSubmission),
        ))
        expect(yield* next).toStrictEqual({ kind: "submission", submission })
        expect(yield* readPreferences(yield* patch({ mode: "dark" }, session, url))).toStrictEqual({ ...defaults, mode: "dark" })
        expect(yield* next).toStrictEqual({ kind: "preferences" })
      }),
      () => sql`ALTER TABLE "user" DROP CONSTRAINT "user_mode_not_light"`.pipe(Effect.asVoid),
    )
  })))
