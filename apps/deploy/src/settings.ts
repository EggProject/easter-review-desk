import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const name = Schema.String.check(Schema.isPattern(/^[\w-][\w.-]*$/))
const relative = Schema.String.check(Schema.isPattern(/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/))
const positive = Schema.Int.check(Schema.isGreaterThan(0))
const variable = Schema.String.check(Schema.isPattern(/^[A-Z][A-Z0-9_]*$/))
const wait = Schema.Struct({ intervalMs: positive, attempts: positive })

const schema = Schema.Struct({
  version: Schema.String.check(Schema.isPattern(/^\d+\.\d+\.\d+$/)),
  configVariable: variable,
  sources: Schema.Struct({
    dockerfile: relative,
    backupDockerfile: relative,
    nasCompose: relative,
    nasPostgresCompose: relative,
    serveDesk: relative,
    serveHtml: relative,
    nasExample: relative,
  }),
  output: Schema.Struct({
    workFolder: name,
    settings: name,
    compose: name,
    images: name,
    authEnv: name,
    resticEnv: name,
    postgresPassword: name,
    serveDesk: name,
    serveHtml: name,
    // Owner-only permission bits in decimal: 448 is 0700 and 384 is 0600.
    directoryMode: Schema.Literal(448),
    secretMode: Schema.Literal(384),
    passwordBytes: Schema.Int.check(Schema.isBetween({ minimum: 16, maximum: 64 })),
  }),
  secretKeys: Schema.Array(variable),
  defaults: Schema.Record(variable, Schema.String),
  nas: Schema.Struct({ serveFolder: name, pgDumpMajor: positive }),
  template: Schema.Struct({ passthrough: Schema.Array(variable) }),
  dsm: Schema.Struct({
    entry: Schema.String.check(Schema.isPattern(/^\/[\w./-]+$/)),
    session: name,
  }),
  waits: Schema.Struct({ image: wait, stopped: wait, running: wait }),
})

export type Settings = typeof schema.Type
export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const config: Settings = decodeSettings(settings)
