import { storage } from "../../src/config.ts"
import { join } from "node:path"
import { Database } from "bun:sqlite"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber, Layer } from "effect"
import { SqlClient, Statement } from "effect/sql"
import { access } from "../../src/auth/access.ts"
import { redeemPath } from "../../src/auth/html.ts"
import { readDeskSnapshot } from "../../src/queries/desk-snapshot.ts"
import { migrations } from "../../src/runtime/migrations.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { sqliteTestStore } from "../storage/test-store.ts"
import { desk, htmlOrigin, openAuth, signIn } from "./signed-session.ts"

const day = 86_400_000

// A signed-in Desk on a migrated store, and the two requests of a page load that need the session.
const openDesk = Effect.gen(function* () {
  const folder = yield* tempFolder
  const store = yield* Layer.build(sqliteTestStore(folder).pipe(Layer.provideMerge(BunFileSystem.layer)))
  yield* migrate(migrations).pipe(Effect.provideContext(store))
  const { auth, secret } = yield* openAuth(folder)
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
  return { folder, store, auth, session, loadHtml }
})

it.live("loads the page while another connection holds the write lock of the store", () =>
  Effect.scoped(Effect.gen(function* () {
    const { folder, loadHtml } = yield* openDesk
    const writer = yield* Effect.acquireRelease(
      Effect.sync(() => new Database(join(folder, storage.database))),
      (database) => Effect.sync(() => { database.close() }),
    )
    writer.run("BEGIN IMMEDIATE")
    expect(yield* loadHtml).toStrictEqual([200, 204])
    writer.run("ROLLBACK")
  })))

it.live("refreshes an old session and loads the page while the Desk snapshot is being read", () =>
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
