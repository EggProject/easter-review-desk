import { Effect } from "effect"
import { SqlClient, type Statement } from "effect/sql"
import { invalidHistory } from "./history.ts"

export interface Table {
  readonly name: string
  readonly required: readonly string[]
  readonly keys: ReadonlyArray<readonly string[]>
  readonly references?: ReadonlyArray<readonly [column: string, parent: string, target: string]>
}

export const tables: ReadonlyArray<Table & { readonly since: number }> = [
  { since: 1, name: "review_identity", required: ["id"], keys: [["id"]] },
  { since: 1, name: "review_round", required: ["review_id", "n", "at", "summary"], keys: [["review_id", "n"]] },
  {
    since: 2, name: "review_lifecycle", keys: [["review_id"]],
    required: ["review_id", "status", "kind", "title", "issue_key", "session_id", "options"],
  },
  {
    since: 2, name: "review_decision", keys: [["id"]],
    required: ["id", "review_id", "review_title", "issue_key", "session_id", "outcome", "option_label", "note", "at"],
  },
  { since: 2, name: "review_comment", required: ["review_id", "n", "author", "text", "at"], keys: [["review_id", "n"]] },
  {
    since: 3, name: "review_intake", required: ["review_id", "n", "page", "content", "media"],
    keys: [["review_id", "n"], ["decision_id"]],
  },
  {
    since: 4, name: "review_mark", required: ["id", "review_id", "round", "n", "marker"],
    keys: [["id"], ["capture"], ["review_id", "n"]],
  },
  {
    since: 5, name: "review_frame_result", required: ["review_id", "round", "frame_id", "verdict"],
    keys: [["review_id", "round", "frame_id"]],
  },
  {
    since: 6, name: "follow_task", required: ["task_id", "review_id", "n", "title", "created_at", "status"],
    keys: [["task_id"], ["review_id", "n"]],
  },
  { since: 7, name: "submission", required: ["id", "page_url", "page_title", "sent_at", "marks"], keys: [["id"]] },
  { since: 9, name: "session", required: ["id"], keys: [["id"]] },
]

function tableViolations(sql: SqlClient.SqlClient, owned: readonly Table[]) {
  const violations: Statement.Fragment[] = []
  for (const { name, required, keys, references } of owned) {
    const columns = required.map(column => sql`${sql(column)} IS NULL`)
    violations.push(sql`EXISTS (SELECT FROM ${sql(name)} WHERE ${sql.or(columns)})`)
    for (const key of keys) {
      const fields = key.map(column => sql`${sql(column)}`)
      const present = fields.map(field => sql`${field} IS NOT NULL`)
      violations.push(sql`EXISTS (SELECT FROM ${sql(name)} WHERE ${sql.and(present)}
        GROUP BY ${sql.csv(fields)} HAVING count(*) > 1)`)
    }
    for (const [column, parent, target] of references ?? []) {
      violations.push(sql`EXISTS (SELECT FROM ${sql(name)} child WHERE child.${sql(column)} IS NOT NULL AND
        NOT EXISTS (SELECT FROM ${sql(parent)} parent WHERE parent.${sql(target)} = child.${sql(column)}))`)
    }
  }
  return violations
}

export const validateTables = Effect.fnUntraced(function* (version: number, owned: readonly Table[]) {
  const sql = yield* SqlClient.SqlClient
  if ((yield* sql`SELECT 1 WHERE ${sql.or(tableViolations(sql, owned))}`).length) {
    return yield* invalidHistory(`Invalid required field, key or reference after migration ${String(version)}`, version)
  }
})

export const validateConstraints = Effect.fnUntraced(function* (version: number) {
  const sql = yield* SqlClient.SqlClient
  const violations = tableViolations(sql, tables.filter(table => table.since <= version))
  for (const [since, table] of [[1, "review_round"], [2, "review_lifecycle"], [6, "follow_task"]] as const) {
    if (version >= since) violations.push(sql`EXISTS (SELECT FROM ${sql(table)} child
      WHERE NOT EXISTS (SELECT FROM review_identity parent WHERE parent.id = child.review_id))`)
  }
  if (version >= 2) {
    for (const name of ["review_comment", "review_decision"]) {
      violations.push(sql`EXISTS (SELECT FROM ${sql(name)} child
        WHERE NOT EXISTS (SELECT FROM review_lifecycle parent WHERE parent.review_id = child.review_id))`)
    }
  }
  if (version >= 3) violations.push(sql`EXISTS (SELECT FROM review_intake i
    WHERE NOT EXISTS (SELECT FROM review_round r WHERE r.review_id = i.review_id AND r.n = i.n)
       OR (i.decision_id IS NOT NULL AND NOT EXISTS (SELECT FROM review_decision d WHERE d.id = i.decision_id)))`)
  for (const [since, table] of [[4, "review_mark"], [5, "review_frame_result"]] as const) {
    if (version >= since) violations.push(sql`EXISTS (SELECT FROM ${sql(table)} child
      WHERE NOT EXISTS (SELECT FROM review_intake parent WHERE parent.review_id = child.review_id AND parent.n = child.round))`)
  }
  if (version >= 6) violations.push(sql`EXISTS (SELECT FROM follow_task WHERE status = 'working'
    GROUP BY review_id HAVING count(*) > 1)`)
  if (violations.length && (yield* sql`SELECT 1 WHERE ${sql.or(violations)}`).length) {
    return yield* invalidHistory(`Invalid required field, key or reference after migration ${String(version)}`, version)
  }
})
