import { sql, type Kysely } from "kysely"
import { config } from "../config.ts"

export async function attempts(db: Kysely<unknown>) {
  await sql`CREATE TABLE IF NOT EXISTS desk_attempt (
    email TEXT PRIMARY KEY, attempts INTEGER NOT NULL, until_ms BIGINT NOT NULL
  )`.execute(db)
  const { attempts: limit, lockMs } = config.auth
  return {
    async reserve(email: string, now: number) {
      // The write and limit check must serialize even across concurrent server processes.
      const result = await sql`INSERT INTO desk_attempt (email, attempts, until_ms)
        VALUES (${email}, 1, ${now + lockMs})
        ON CONFLICT (email) DO UPDATE SET
          attempts = CASE WHEN desk_attempt.until_ms <= ${now} THEN 1 ELSE desk_attempt.attempts + 1 END,
          until_ms = excluded.until_ms
        WHERE desk_attempt.attempts < ${limit} OR desk_attempt.until_ms <= ${now}
        RETURNING email`.execute(db)
      return result.rows.length === 1
    },
    async clear(email: string) {
      await sql`DELETE FROM desk_attempt WHERE email = ${email}`.execute(db)
    },
  }
}
