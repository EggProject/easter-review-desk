import { config } from "../../src/settings.ts"
import { prepareStore } from "../../src/runtime/prepare.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Exit, Scope } from "effect"
import { openTestPostgres } from "../runtime/postgres.ts"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { interruptibleDatabase } from "./database.ts"
import { desk, signIn } from "./signed-session.ts"

it.live("keeps the signed session when PostgreSQL drops the idle identity connection", () =>
  Effect.gen(function* () {
    const dataFolder = yield* tempFolder
    const parent = yield* Effect.scope
    const initial = yield* Scope.fork(parent)
    const replacement = yield* Scope.fork(parent)
    const database = yield* openTestPostgres(dataFolder).pipe(Scope.provide(initial))
    yield* Effect.scoped(prepareStore({ dataFolder, database }))
    const { auth } = yield* openIdentity({ dataFolder, database }, new URL(desk), config)
    const { session, cookie } = yield* signIn(auth)
    yield* Scope.close(initial, Exit.void)
    yield* openTestPostgres(dataFolder).pipe(Scope.provide(replacement))
    const current = yield* Effect.promise(() => auth.api.getSession({ headers: new Headers({ cookie }) }))
    expect(current?.session.id).toBe(session.id)
  }))

it.live("rejects a disconnected authentication query and keeps serving the signed session", () =>
  Effect.gen(function* () {
    const { database, interruptNextQuery } = yield* interruptibleDatabase
    const dataFolder = yield* tempFolder
    yield* Effect.scoped(prepareStore({ dataFolder, database }))
    const { auth } = yield* openIdentity({ database, dataFolder }, new URL(desk), config)
    const { session, cookie } = yield* signIn(auth)
    const context = yield* Effect.promise(() => auth.$context)
    interruptNextQuery()
    const failure = yield* Effect.flip(Effect.tryPromise({
      try: () => context.adapter.findOne({ model: "session", where: [{ field: "id", value: session.id }] }),
      catch: (cause) => String(cause),
    }))
    expect(failure).toContain("Connection terminated unexpectedly")
    const current = yield* Effect.promise(() => auth.api.getSession({ headers: new Headers({ cookie }) }))
    expect(current?.session.id).toBe(session.id)
  }))
