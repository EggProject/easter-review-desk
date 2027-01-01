import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { base, textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import type { Records } from "./release-records.ts"

export const pending = [
  [12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"],
] as const

export const issuedChecksums = [
  "6a7d6767e95793c5608a61e8bcec775aefbc7f13aa6d47a10f5544e90c1dbe2f",
  "16bebb1ac47bd1c5af386554625184ce02f6c2acf7459ce59b7ae42bb57bb85d",
  "5b5d6c36f7d164938fcfc586e1b0ed0ca42b2ce90bf62aef63ef0db751bae940",
  "b49dca504124fd19e2bb244cafd600293e9ea02a7eb73cd790761e9c177d9ff9",
  "34bb3001941b8034497801cefd026b62cbb508241fd20f1e954caebe364cbe86",
] as const

// The release already has the identity and attempt tables. Append connection DDL in catalog order.
export const upgradedSchema = (records: typeof Records.Type) => records.schema.flatMap(statement => {
  if (statement.startsWith("CREATE TABLE effect_sql_migrations ")) return [
    "CREATE TABLE desk_migration_history (version integer NOT NULL, adopted integer NOT NULL, digest text NOT NULL)",
    statement.slice(0, -1) + ", checksum text)",
    "CREATE TABLE extension_connection (issuer text NOT NULL, jti text NOT NULL, client_id text NOT NULL, resource text NOT NULL, account_id text NOT NULL, installation text NOT NULL, expires_at timestamp with time zone NOT NULL, state text NOT NULL)",
  ]
  if (statement.startsWith("ALTER TABLE effect_sql_migrations ")) return [
    "ALTER TABLE desk_migration_history ADD CONSTRAINT desk_migration_history_pkey PRIMARY KEY (version)",
    "ALTER TABLE desk_migration_history ADD CONSTRAINT desk_migration_history_version_check CHECK ((version = 1))",
    statement,
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_installation_check CHECK ((installation ~ '^[a-p]{32}$'::text))",
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_issuer_check CHECK ((issuer <> ''::text))",
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_jti_check CHECK ((jti <> ''::text))",
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_pkey PRIMARY KEY (issuer, jti)",
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_state_check CHECK ((state = ANY (ARRAY['active'::text, 'revoked'::text])))",
  ]
  if (statement.startsWith("ALTER TABLE follow_task ") && statement.includes(" FOREIGN KEY ")) return [
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_account_id_fkey FOREIGN KEY (account_id) REFERENCES \"user\"(id) ON DELETE CASCADE",
    "ALTER TABLE extension_connection ADD CONSTRAINT extension_connection_client_id_resource_fkey FOREIGN KEY (client_id, resource) REFERENCES \"oauthClientResource\"(\"clientId\", \"resourceId\") ON DELETE CASCADE",
    statement,
  ]
  return [statement]
})

export const upgradedRows = (records: typeof Records.Type): typeof records.rows => {
  const [classic, ...others] = records.rows.user
  return { ...records.rows, user: [{ ...classic, theme: "eggproject" }, ...others] }
}

export const preferences = {
  classic: { theme: "eggproject", mode: "dark", language: "en" },
  current: { theme: "eggproject", mode: "light", language: "hu" },
  unset: { theme: null, mode: null, language: null },
}
export const changedResponses = {
  classic: preferences.classic,
  original: preferences.classic,
  update: { ...preferences.classic, mode: "light" },
  updated: { ...preferences.classic, mode: "light" },
}

// The release has only user passages. These additional agent marks exercise step twelve.
const point = { x: 0, y: 0, w: 0, h: 0 }
const note = { author: "agent", n: 1, note: "Check this.", ...point } as const
const element = { ...note, sideId: "a", width: 390, anchor: { selector: "#action", text: "Continue" } } as const
const area = { ...element, n: 2, x: 0.25, y: 0.5, w: 0.5, h: 0.25 }
export const markedPage = {
  ...base, kind: "html", question: "Árvíztűrő tükörfúrógép",
  html: { flavor: "mockup", widths: [390], states: [{ label: "Before", folder: "old", entry: "main.html" }] },
  markers: [element, area],
} satisfies UploadMeta
export const upgradedPage = { ...markedPage, markers: [{ ...element, w: 1, h: 1 }, area] } satisfies UploadMeta
export const markedText = {
  ...textItem, before: { ...textItem.before, text: "anchor" },
  markers: [{ ...note, passage: { side: "before", start: 0, end: 6, quote: "anchor" } }],
} satisfies UploadMeta
