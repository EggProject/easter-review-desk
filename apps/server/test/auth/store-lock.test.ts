import { transientTestStore } from "../storage/test-store.ts"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Exit, Fiber, Layer, Scope } from "effect"
import { SqlClient, Statement } from "effect/sql"
import { openTestPostgres } from "../runtime/postgres.ts"
import { openIdentity } from "../../src/auth/open.ts"
import { access } from "../../src/auth/access.ts"
import { redeemPath } from "../../src/auth/html.ts"
import { readDeskSnapshot } from "../../src/queries/desk-snapshot.ts"
import { migrations } from "../../src/runtime/migrations.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { desk, htmlOrigin, openAuth, signIn } from "./signed-session.ts"

const day = 86_400_000

// A signed-in Desk on a migrated store, and the two requests of a page load that need the session.
const openDesk = Effect.gen(function* () {
  const folder = yield* tempFolder
  // PGlite serializes every transaction on a single connection. Give the identity pool
  // its own cluster to exercise concurrent requests while the application transaction is paused.
  const { auth, secret } = yield* openAuth(yield* tempFolder)
  const store = yield* Layer.build(transientTestStore(folder).pipe(Layer.provideMerge(BunFileSystem.layer)))
  yield* migrate(migrations).pipe(Effect.provideContext(store))
  const { session, cookie } = yield* signIn(auth)
  const handle = access(auth, secret, desk, htmlOrigin, () => Promise.resolve(new Response()), () => 0, () => {})
  const respond = (request: Request) => Effect.promise(async () => {
    const response = await handle(request, new URL(request.url).pathname)
    if (!response) throw new Error("Not answered by the access check")
    return response
  })
  const loadHtml = Effect.gen(function* () {
    const issued = yield* respond(new Request(new URL("/api/html-ticket", desk), { method: "POST", headers: { cookie } }))
    const ticket = yield* Effect.promise(() => issued.text())
    const redeemed = yield* respond(new Request(new URL(redeemPath, htmlOrigin), {
      method: "POST", headers: { origin: desk }, body: ticket,
    }))
    return [issued.status, redeemed.status]
  })
  return { store, auth, session, loadHtml }
})

it.live("serves HTML access tickets while the independent application cluster has a locked table", () =>
  Effect.scoped(Effect.gen(function* () {
    const { store, loadHtml } = yield* openDesk
    yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* sql.withTransaction(Effect.gen(function* () {
        yield* sql`LOCK TABLE submission IN ACCESS EXCLUSIVE MODE`
        expect(yield* loadHtml).toStrictEqual([200, 204])
      }))
    }).pipe(Effect.provideContext(store))
  })))

it.live("refreshes the identity session while an independent application cluster reads a Desk snapshot", () =>
  Effect.scoped(Effect.gen(function* () {
    const { store, auth, session, loadHtml } = yield* openDesk
    const context = yield* Effect.promise(() => auth.$context)
    // Older than the update age, so the next session check writes the new expiry.
    const aged = new Date(session.expiresAt.valueOf() - 2 * day)
    const where = [{ field: "id", value: session.id }]
    yield* Effect.promise(() => context.adapter.update({ model: "session", where, update: { expiresAt: aged } }))
    const reading = yield* Deferred.make<undefined>()
    yield* Effect.flatMap(SqlClient.SqlClient, (sql) => sql`
      INSERT INTO submission (id, page_url, page_title, sent_at, marks) VALUES ('before', 'https://example.com/', 'Card', '2026-01-01T10:00:00Z', '[]')
    `).pipe(Effect.provideContext(store))
    const release = yield* Deferred.make<undefined>()
    const snapshot = yield* Effect.forkChild(readDeskSnapshot.pipe(
      Effect.provideService(Statement.CurrentTransformer, (statement) =>
        statement.compile()[0].includes("FROM submission")
          ? Deferred.succeed(reading, undefined).pipe(Effect.andThen(Deferred.await(release)), Effect.as(statement))
          : Effect.succeed(statement)),
      Effect.provideContext(store),
    ))
    yield* Deferred.await(reading)

    expect(yield* loadHtml).toStrictEqual([200, 204])
    const refreshed = yield* Effect.promise(() => context.adapter.findOne<{ expiresAt: Date }>({ model: "session", where }))
    expect(refreshed?.expiresAt.valueOf(), "the refreshed expiry").toBeGreaterThan(aged.valueOf())

    yield* Deferred.succeed(release, undefined)
    expect(yield* Fiber.join(snapshot)).toMatchObject({ submissions: [{ id: "before" }] })
  })))

it.live("keeps the signed session when PostgreSQL drops the idle identity connection", () =>
  Effect.gen(function* () {
    const dataFolder = yield* tempFolder
    const parent = yield* Effect.scope
    const initial = yield* Scope.fork(parent)
    const replacement = yield* Scope.fork(parent)
    const database = yield* openTestPostgres(dataFolder).pipe(Scope.provide(initial))
    const { auth } = yield* openIdentity({ dataFolder, host: "127.0.0.1", port: 0, database }, new URL(desk))
    const { session, cookie } = yield* signIn(auth)
    yield* Scope.close(initial, Exit.void)
    yield* openTestPostgres(dataFolder).pipe(Scope.provide(replacement))
    const current = yield* Effect.promise(() => auth.api.getSession({ headers: new Headers({ cookie }) }))
    expect(current?.session.id).toBe(session.id)
  }))
