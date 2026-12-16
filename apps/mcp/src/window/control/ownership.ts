import { Database, SQLiteError } from "bun:sqlite"
import { join } from "node:path"

export function claimProfile(profile: string, waitMs = 0) {
  const database = new Database(join(profile, "desk-window.sqlite"))
  try {
    if (waitMs > 0) database.run(`PRAGMA busy_timeout = ${String(waitMs)}`)
    // SQLite releases the reservation even if the owner process dies.
    database.run("BEGIN IMMEDIATE")
    return () => { database.close() }
  } catch (error) {
    database.close()
    if (error instanceof SQLiteError && error.code === "SQLITE_BUSY") return undefined
    throw error
  }
}
