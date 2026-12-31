import { createHash } from "node:crypto"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { invalidHistory } from "./history.ts"

const definitions = Schema.decodeUnknownEffect(Schema.Array(Schema.Struct({ definition: Schema.String })))

export const emptySchema = "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"

// Compare only objects owned by this history. Other services have independent schemas.
export const schemaChecksum = Effect.fnUntraced(function* (tables: readonly string[]) {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`
    WITH owned AS (
      SELECT * FROM pg_class WHERE relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = current_schema())
        AND relname IN ${sql.in(tables)}
    )
    SELECT definition FROM (
      SELECT concat_ws('|', 'relation', relname, relkind, relpersistence, relrowsecurity,
        relispartition, relhassubclass) AS definition FROM owned
      UNION ALL
      SELECT concat_ws('|', 'column', t.relname, a.attnum, a.attname, format_type(a.atttypid, a.atttypmod),
          a.attnotnull, a.attidentity, a.attgenerated, a.attisdropped, a.attcollation::regcollation,
          pg_get_expr(d.adbin, d.adrelid))
        FROM owned t JOIN pg_attribute a ON a.attrelid = t.oid
        LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum WHERE a.attnum > 0
      UNION ALL
      SELECT concat_ws('|', 'constraint', t.relname, c.conname, c.convalidated, pg_get_constraintdef(c.oid))
        FROM owned t JOIN pg_constraint c ON c.conrelid = t.oid WHERE c.contype <> 'n'
      UNION ALL
      SELECT concat_ws('|', 'index', t.relname, i.indisvalid, i.indisready, i.indislive,
          replace(pg_get_indexdef(i.indexrelid), ' ON ' || quote_ident(current_schema()) || '.', ' ON '))
        FROM owned t JOIN pg_index i ON i.indrelid = t.oid
      UNION ALL
      SELECT concat_ws('|', 'view', relname, pg_get_viewdef(oid)) FROM owned WHERE relkind = 'v'
      UNION ALL
      SELECT concat_ws('|', 'rule', t.relname, r.rulename)
        FROM owned t JOIN pg_rewrite r ON r.ev_class = t.oid
        WHERE r.ev_type <> '1' -- The SELECT rule is already covered by pg_get_viewdef.
      UNION ALL
      SELECT concat_ws('|', 'trigger', t.relname, g.tgenabled,
          replace(pg_get_triggerdef(g.oid), ' ON ' || quote_ident(current_schema()) || '.', ' ON '),
          p.prosrc, p.prosecdef, p.proconfig, l.lanname, NULLIF(p.provolatile, 'v'))
        FROM owned t JOIN pg_trigger g ON g.tgrelid = t.oid
        JOIN pg_proc p ON p.oid = g.tgfoid JOIN pg_language l ON l.oid = p.prolang
        WHERE NOT g.tgisinternal
      UNION ALL
      SELECT concat_ws('|', 'disabled', t.relname, g.tgenabled)
        FROM owned t JOIN pg_trigger g ON g.tgrelid = t.oid WHERE g.tgisinternal AND g.tgenabled <> 'O'
    ) AS definitions ORDER BY definition COLLATE "C"`
  const checked = yield* definitions(rows).pipe(Effect.mapError(() => invalidHistory("Invalid PostgreSQL schema")))
  return createHash("sha256").update(JSON.stringify(checked.map(row => row.definition))).digest("hex")
})
