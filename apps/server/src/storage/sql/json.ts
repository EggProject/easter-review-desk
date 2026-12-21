import type { SqlClient, Statement } from "effect/sql"

// SQLite reads JSON text with its json1 functions; PostgreSQL needs the json type and its own names.
// Keys are fixed names of the stored documents, never input, so they are written as literals.
type Fragment = Statement.Fragment

const key = (name: string) => {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new Error(`Invalid JSON key: ${name}`)
  return name
}
const label = (sql: SqlClient.SqlClient, name: string) => sql.literal(`'${key(name)}'`)
const path = (sql: SqlClient.SqlClient, name: string) => sql.literal(`'$.${key(name)}'`)

// One member of a JSON object as an SQL value; PostgreSQL returns it as text.
export const jsonField = (sql: SqlClient.SqlClient, json: Fragment, name: string) => sql.onDialectOrElse({
  pg: () => sql`(CAST(${json} AS json) ->> ${label(sql, name)})`,
  orElse: () => sql`json_extract(${json}, ${path(sql, name)})`,
})

// The elements of a JSON array member as rows with a value column.
export const jsonElements = (sql: SqlClient.SqlClient, json: Fragment, name: string, alias: string) => sql.onDialectOrElse({
  pg: () => sql`json_array_elements(CAST(${json} AS json) -> ${label(sql, name)}) AS ${sql(alias)}(value)`,
  orElse: () => sql`json_each(${json}, ${path(sql, name)}) AS ${sql(alias)}`,
})

export const jsonObject = (sql: SqlClient.SqlClient, entries: ReadonlyArray<readonly [string, Fragment]>) => {
  const members = sql.csv(entries.map(([name, value]) => sql`${label(sql, name)}, ${value}`))
  return sql.onDialectOrElse({
    pg: () => sql`json_build_object(${members})`,
    orElse: () => sql`json_object(${members})`,
  })
}

export const jsonArray = (sql: SqlClient.SqlClient, value: Fragment, order: Fragment) => sql.onDialectOrElse({
  pg: () => sql`json_agg(${value} ORDER BY ${order})`,
  orElse: () => sql`json_group_array(${value} ORDER BY ${order})`,
})

// Stored JSON text embedded in a built document.
export const jsonParse = (sql: SqlClient.SqlClient, text: Fragment) => sql.onDialectOrElse({
  pg: () => sql`CAST(${text} AS json)`,
  orElse: () => sql`json(${text})`,
})

// A built document as the text the columns store; SQLite builds text already.
export const jsonText = (sql: SqlClient.SqlClient, json: Fragment) => sql.onDialectOrElse({
  pg: () => sql`CAST(${json} AS text)`,
  orElse: () => json,
})

export const isJson = (sql: SqlClient.SqlClient, column: Fragment) => sql.onDialectOrElse({
  pg: () => sql`(${column} IS JSON)`,
  orElse: () => sql`json_valid(${column})`,
})
