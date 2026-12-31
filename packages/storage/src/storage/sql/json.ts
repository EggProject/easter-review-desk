import type { SqlClient, Statement } from "effect/sql"

// Keys are fixed names of the stored documents, never input, so they are written as literals.
type Fragment = Statement.Fragment

const key = (name: string) => {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new Error(`Invalid JSON key: ${name}`)
  return name
}
const label = (sql: SqlClient.SqlClient, name: string) => sql.literal(`'${key(name)}'`)

// One member of a JSON object as an SQL value; PostgreSQL returns it as text.
export const jsonField = (sql: SqlClient.SqlClient, json: Fragment, name: string) => sql`(CAST(${json} AS json) ->> ${label(sql, name)})`

// The elements of a JSON array member as rows with a value column.
export const jsonElements = (sql: SqlClient.SqlClient, json: Fragment, name: string, alias: string) => sql`json_array_elements(CAST(${json} AS json) -> ${label(sql, name)}) AS ${sql(alias)}(value)`

export const jsonObject = (sql: SqlClient.SqlClient, entries: ReadonlyArray<readonly [string, Fragment]>) => {
  const members = sql.csv(entries.map(([name, value]) => sql`${label(sql, name)}, ${value}`))
  return sql`json_build_object(${members})`
}

export const jsonArray = (sql: SqlClient.SqlClient, value: Fragment, order: Fragment) => sql`json_agg(${value} ORDER BY ${order})`

// Stored JSON text embedded in a built document.
export const jsonParse = (sql: SqlClient.SqlClient, text: Fragment) => sql`CAST(${text} AS json)`

export const jsonText = (sql: SqlClient.SqlClient, json: Fragment) => sql`CAST(${json} AS text)`

export const isJson = (sql: SqlClient.SqlClient, column: Fragment) => sql`(${column} IS JSON)`
