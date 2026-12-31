import { readFile } from "node:fs/promises"
import { Client } from "pg"
import { testDatabase } from "../runtime/postgres.ts"

// Open an independent reader on the same live database as the process under test.
export async function rows(folder: string, query: string, ...bindings: string[]): Promise<readonly unknown[]> {
  const { passwordFile, ...database } = testDatabase(folder)
  const connection = new Client({ ...database, password: await readFile(passwordFile, "utf8") })
  try {
    await connection.connect()
    return (await connection.query<Record<string, unknown>>(query, bindings)).rows
  } finally {
    await connection.end()
  }
}
