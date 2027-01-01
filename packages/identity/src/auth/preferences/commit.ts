import { runWithAdapter } from "@better-auth/core/context"
import { createKyselyAdapter, kyselyAdapter } from "@better-auth/kysely-adapter"
import type { PreferencesPatch } from "@easter-review-desk/http-contract/preferences/preferences"
import { sql } from "kysely"
import type { Identity } from "../identity.ts"

export type CommitPreferences = <T>(write: () => Promise<T | null>) => Promise<T | null>

export async function updatePreferences(
  auth: Identity, headers: Headers, body: PreferencesPatch,
  session: { readonly id: string; readonly userId: string }, commit: CommitPreferences,
) {
  const { adapter, options } = await auth.$context
  const { kysely } = await createKyselyAdapter(options)
  if (!kysely) throw new Error("Missing authentication database")
  let saved: unknown

  // Only Better Auth's user update enters the publishing order. Session lookup,
  // connection acquisition and response handling stay outside it.
  const update = async <T>(input: Parameters<typeof adapter.update>[0]) => {
    if (input.model !== "user") return adapter.update<T>(input)
    return kysely.connection().execute((connection) => commit(() => connection.transaction().execute(async (transaction) => {
      const current = await sql`SELECT 1 FROM desk_auth_session AS active
        JOIN "user" AS account ON account.id = active."userId"
        WHERE active.id = ${session.id} AND account.id = ${session.userId}
          AND active."expiresAt" > statement_timestamp()
        FOR SHARE OF active NOWAIT FOR NO KEY UPDATE OF account NOWAIT`.execute(transaction)
      if (!current.rows.length) return null
      const writer = kyselyAdapter(transaction, { type: "postgres" })(options)
      const user = await writer.update<T>(input)
      saved = user
      return user
    })))
  }

  await runWithAdapter({ ...adapter, update }, () => auth.api.updateUser({ headers, body }))
  return saved
}
