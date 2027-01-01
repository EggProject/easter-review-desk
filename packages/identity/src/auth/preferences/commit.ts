import { runWithAdapter } from "@better-auth/core/context"
import { createKyselyAdapter, kyselyAdapter } from "@better-auth/kysely-adapter"
import type { PreferencesPatch } from "@easter-review-desk/http-contract/preferences/preferences"
import { Predicate } from "effect"
import { sql } from "kysely"
import { Client, type Pool } from "pg"
import type { Identity } from "../identity.ts"

export type CommitPreferences = <T>(write: () => Promise<T | null>) => Promise<T | null>

// Better Auth's adapter does not take Kysely's query cancellation options.
// Use a separate connection so cancellation still works with a full pool.
// The target stays checked out until the cancellation has finished.
async function cancelStatement(pool: Pool, processId: number) {
  const client = new Client(pool.options)
  try {
    await client.connect()
    await client.query("SELECT pg_cancel_backend($1)", [processId])
  } finally {
    await client.end()
  }
}

async function writeUser<T>(
  signal: AbortSignal, pool: Pool | undefined, processId: number, update: () => Promise<T>,
) {
  signal.throwIfAborted()
  let cancellation: Promise<void> | undefined
  const cancel = () => {
    // Even when the control connection fails, the abort check before
    // COMMIT will roll back the completed statement.
    if (pool) cancellation = cancelStatement(pool, processId).catch(() => undefined)
  }
  signal.addEventListener("abort", cancel, { once: true })
  try {
    return await update()
  } finally {
    signal.removeEventListener("abort", cancel)
    if (cancellation) await cancellation
  }
}

export async function updatePreferences(
  auth: Identity, request: Request, body: PreferencesPatch,
  session: { readonly id: string; readonly userId: string }, commit: CommitPreferences,
) {
  const { signal } = request
  signal.throwIfAborted()
  const { adapter, options } = await auth.$context
  const pool = auth.preferencesDatabase
  const { kysely } = await createKyselyAdapter(pool ? { database: pool } : options)
  if (!kysely) throw new Error("Missing authentication database")
  const wait = pool ? { signal, inflightQueryAbortStrategy: "cancel query" } as const : { signal }
  let saved: unknown

  const update = async <T>(input: Parameters<typeof adapter.update>[0]) => {
    if (input.model !== "user") return adapter.update<T>(input)
    const write = async (transaction: Parameters<typeof kyselyAdapter>[0]) => {
      signal.throwIfAborted()
      await sql`LOCK TABLE "user" IN ROW EXCLUSIVE MODE NOWAIT`.execute(transaction)
      await sql`LOCK TABLE desk_auth_session IN ROW SHARE MODE NOWAIT`.execute(transaction)
      const current = await sql<{ processId: number }>`SELECT pg_backend_pid() AS "processId"
        FROM desk_auth_session AS active JOIN "user" AS account ON account.id = active."userId"
        WHERE active.id = ${session.id} AND account.id = ${session.userId}
          AND active."expiresAt" > statement_timestamp()
        FOR SHARE OF active NOWAIT FOR NO KEY UPDATE OF account NOWAIT`.execute(transaction)
      const owner = current.rows[0]
      if (!owner) return null
      const writer = kyselyAdapter(transaction, { type: "postgres" })(options)
      const user = await writeUser(signal, pool, owner.processId, () => writer.update<T>(input))
      signal.throwIfAborted()
      return user
    }
    try {
      // Only start the transaction once the snapshot has released its
      // permit. A session must still be able to sign out in the meantime.
      const user = await kysely.connection().execute((connection) =>
        commit(() => connection.transaction().execute(write)), { signal })
      saved = user
      return user
    } catch (cause) {
      signal.throwIfAborted()
      if (!Predicate.hasProperty(cause, "code") || cause.code !== "55P03") throw cause
    }
    // The session lock ends with this statement. Logout remains possible
    // while we wait for the account outside the publication order.
    await sql`SELECT 1 FROM desk_auth_session WHERE id = ${session.id} FOR SHARE`.execute(kysely, wait)
    const user = await kysely.connection().execute(async (connection) => {
      signal.throwIfAborted()
      const transaction = await connection.startTransaction().execute()
      try {
        await sql`LOCK TABLE "user" IN ROW EXCLUSIVE MODE`.execute(transaction, wait)
        await sql`SELECT 1 FROM "user" WHERE id = ${session.userId} FOR NO KEY UPDATE`.execute(transaction, wait)
        return await commit(async () => {
          const updated = await write(transaction)
          signal.throwIfAborted()
          await transaction.commit().execute()
          return updated
        })
      } finally {
        if (!transaction.isCommitted && !transaction.isRolledBack) await transaction.rollback().execute()
      }
    }, { signal })
    saved = user
    return user
  }

  await runWithAdapter({ ...adapter, update }, () => auth.api.updateUser({ headers: request.headers, body }))
  return saved
}
