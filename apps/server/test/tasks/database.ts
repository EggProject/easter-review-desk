import { Database, type SQLQueryBindings } from "bun:sqlite"
import { join } from "node:path"

export const rows = (folder: string, query: string, ...bindings: SQLQueryBindings[]): readonly unknown[] => {
  const db = new Database(join(folder, "store.sqlite"), { readonly: true })
  try {
    return db.query(query).all(...bindings)
  } finally {
    db.close()
  }
}
