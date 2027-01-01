import { runWithAdapter } from "@better-auth/core/context"
import { createKyselyAdapter, kyselyAdapter } from "@better-auth/kysely-adapter"
import type { PreferencesPatch } from "@easter-review-desk/http-contract/preferences/preferences"
import { Predicate } from "effect"
import { sql } from "kysely"
import type { Identity } from "../identity.ts"

export type CommitPreferences = <T>(write: () => Promise<T | null>) => Promise<T | null>

export async function updatePreferences(
  auth: Identity, request: Request, body: PreferencesPatch,
  session: { readonly id: string; readonly userId: string }, commit: CommitPreferences,
) {
  const { adapter, options } = await auth.$context
  const { kysely } = await createKyselyAdapter(auth.preferencesDatabase ? { database: auth.preferencesDatabase } : options)
  if (!kysely) throw new Error("Missing authentication database")
  let saved: unknown

  // Only Better Auth's user update enters the publishing order. Session lookup,
  // connection acquisition and response handling stay outside it.
  const update = async <T>(input: Parameters<typeof adapter.update>[0]) => {
    if (input.model !== "user") return adapter.update<T>(input)
    const write = async (transaction: Parameters<typeof kyselyAdapter>[0]) => {
      await sql`LOCK TABLE "user" IN ROW EXCLUSIVE MODE NOWAIT`.execute(transaction)
      await sql`LOCK TABLE desk_auth_session IN ROW SHARE MODE NOWAIT`.execute(transaction)
      const current = await sql`SELECT 1 FROM desk_auth_session AS active
        JOIN "user" AS account ON account.id = active."userId"
        WHERE active.id = ${session.id} AND account.id = ${session.userId}
          AND active."expiresAt" > statement_timestamp()
        FOR SHARE OF active NOWAIT FOR NO KEY UPDATE OF account NOWAIT`.execute(transaction)
      if (!current.rows.length) return null
      const writer = kyselyAdapter(transaction, { type: "postgres" })(options)
      return writer.update<T>(input)
    }
    try {
      const user = await kysely.connection().execute((connection) => commit(() => connection.transaction().execute(write)))
      saved = user
      return user
    } catch (cause) {
      if (!Predicate.hasProperty(cause, "code") || cause.code !== "55P03") throw cause
    }
    // The session lock ends with this statement. Logout remains possible
    // while the transaction waits for the account outside the event order.
    const wait = auth.preferencesDatabase
      ? { signal: request.signal, inflightQueryAbortStrategy: "cancel query" } as const
      : { signal: request.signal }
    await sql`SELECT 1 FROM desk_auth_session WHERE id = ${session.id} FOR SHARE`.execute(kysely, wait)
    const transaction = await kysely.startTransaction().execute()
    try {
      await sql`LOCK TABLE "user" IN ROW EXCLUSIVE MODE`.execute(transaction, wait)
      await sql`SELECT 1 FROM "user" WHERE id = ${session.userId} FOR NO KEY UPDATE`.execute(transaction, wait)
      const user = await commit(async () => {
        const updated = await write(transaction)
        await transaction.commit().execute()
        return updated
      })
      saved = user
      return user
    } finally {
      if (!transaction.isCommitted && !transaction.isRolledBack) await transaction.rollback().execute()
    }
  }

  await runWithAdapter({ ...adapter, update }, () => auth.api.updateUser({ headers: request.headers, body }))
  return saved
}
