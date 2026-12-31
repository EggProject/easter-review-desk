import { StoreMigrator } from "@easter-review-desk/storage/storage"
import { Deferred, Effect, Exit, Layer, Semaphore } from "effect"
import { Migrator } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"

type History = Effect.Success<StoreMigrator["Service"]["read"]>
type Outcome = "commit" | "rollback" | "history" | "checksum" | "schema" | "data"

const invalid = (message: string) => new Migrator.MigrationError({ kind: "BadState", message })

// Each connection takes a private snapshot only when it acquires the shared lock.
// Pause the first at commit or rollback while its writes are still invisible.
export const migrationConnections = Effect.fnUntraced(function* (outcome: Outcome) {
  const semaphore = yield* Semaphore.make(1)
  const finishing = yield* Deferred.make<"commit" | "rollback">()
  const finish = yield* Deferred.make<undefined>()
  const waiting = yield* Deferred.make<undefined>()
  const commits: number[] = []
  let committed: History = {
    schema: "legacy",
    entries: migrations.slice(0, 11).map(({ id, name }) => ({ id, name, created: "100", checksum: null })),
  }

  function connection(first: boolean) {
    const events: string[] = []
    let active = false
    let locked = false
    let staged: History
    const changes: number[] = []
    const observe = (event: string) => {
      if (!active || !locked) throw new Error(`Unlocked ${event}`)
      events.push(event)
    }
    const service = StoreMigrator.of({
      transaction: program => Effect.gen(function* () {
        events.push("begin")
        active = true
        const result = yield* Effect.exit(program)
        const action = Exit.isSuccess(result) ? "commit" : "rollback"
        observe(`start ${action}`)
        if (first) {
          yield* Deferred.succeed(finishing, action)
          yield* Deferred.await(finish)
        }
        if (Exit.isSuccess(result) && changes.length) {
          committed = staged
          commits.push(...changes)
        }
        observe(action)
        if (first && (outcome === "history" || outcome === "checksum")) {
          // Simulate drift after the commit and before the waiting reader resumes.
          committed = { ...committed, entries: committed.entries.map(row => row.id !== 12 ? row :
            outcome === "history" ? { ...row, name: "changed" } : { ...row, checksum: "changed" }) }
        }
        return yield* result
      }).pipe(Effect.ensuring(Effect.suspend(() => {
        active = false
        if (!locked) return Effect.void
        locked = false
        return semaphore.release(1)
      }))),
      lock: Effect.gen(function* () {
        if (!active) return yield* invalid("Lock outside transaction")
        events.push("waiting")
        if (!first) yield* Deferred.succeed(waiting, undefined)
        yield* semaphore.take(1)
        locked = true
        observe("locked")
        staged = committed
      }),
      read: Effect.sync(() => {
        observe(`read ${String(staged.entries.length)}`)
        return staged
      }),
      validateSchema: version => Effect.gen(function* () {
        observe(`schema ${String(version)}`)
        if (!first && outcome === "schema") return yield* invalid("Changed schema")
      }),
      validateRows: steps => Effect.gen(function* () {
        observe(`data ${String(steps.length)}`)
        if (first && outcome === "rollback" && steps.length === 12) return yield* invalid("Cancelled before commit")
        if (!first && outcome === "data") return yield* invalid("Changed data")
      }),
      adopt: (_schema, entries) => Effect.sync(() => {
        observe("adopt")
        staged = { schema: "current", entries, metadata: { version: 1, adopted: entries.length, digest: "" } }
      }),
      apply: ({ id, name, checksum }) => Effect.sync(() => {
        observe(`apply ${String(id)}`)
        changes.push(id)
        const entry = { id, name, checksum, created: "200" }
        staged = { ...staged, entries: [...staged.entries, entry] }
        return entry
      }),
      record: digest => Effect.sync(() => {
        observe("record")
        if (staged.schema !== "current") throw new Error("Missing history schema")
        staged = { ...staged, metadata: { ...staged.metadata, digest } }
      }),
    })
    return { events, layer: Layer.succeed(StoreMigrator, service) }
  }
  return {
    first: connection(true), second: connection(false), commits,
    state: () => committed,
    finishing: Deferred.await(finishing), waiting: Deferred.await(waiting),
    finish: Deferred.succeed(finish, undefined),
  }
})
