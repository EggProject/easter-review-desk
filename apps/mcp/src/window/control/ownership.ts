import { Database, SQLiteError } from "bun:sqlite"
import { join } from "node:path"

export function claimProfile(profile: string) {
  const database = new Database(join(profile, "desk-window.sqlite"))
  try {
    // SQLite releases the reservation even if the owner process dies.
    database.run("BEGIN IMMEDIATE")
    return () => { database.close() }
  } catch (error) {
    database.close()
    if (error instanceof SQLiteError && error.code === "SQLITE_BUSY") return undefined
    throw error
  }
}
