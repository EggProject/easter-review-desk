import { Exit, Schema, SchemaIssue } from "effect"
import { config as settings } from "../settings.ts"
import type { EnvProblem } from "./env-file.ts"
import { nasFields, nasKeys, isNasKey } from "./nas-fields.ts"

const nasSchema = Schema.Struct(nasFields)
export type NasConfig = typeof nasSchema.Type

const decode = Schema.decodeUnknownExit(nasSchema, { errors: "all", onExcessProperty: "error" })
const format = SchemaIssue.makeFormatterStandardSchemaV1()

export type NasValidation =
  | { readonly _tag: "Valid"; readonly config: NasConfig }
  | { readonly _tag: "Invalid"; readonly problems: readonly EnvProblem[] }

function crossProblems(config: NasConfig): EnvProblem[] {
  const problems: EnvProblem[] = []
  if (config.TS_DESK_HOSTNAME === config.TS_HTML_HOSTNAME) {
    problems.push({ key: "TS_HTML_HOSTNAME", message: "a két Tailscale-gépnév nem lehet azonos (TS_DESK_HOSTNAME)" })
  }
  if (config.DESK_PORT === config.HTML_PORT) {
    problems.push({ key: "HTML_PORT", message: "a HTML-port nem lehet azonos a Desk-porttal (DESK_PORT)" })
  }
  if (config.DB === "postgres") {
    // PostgreSQL 16 introduced IS JSON. The backup client cannot dump a newer server.
    const major = Number(/^postgres:(\d+)(?:[.-]|@|$)/.exec(config.POSTGRES_IMAGE)?.[1])
    if (!Number.isInteger(major) || major < 16 || major > settings.nas.pgDumpMajor) {
      problems.push({ key: "POSTGRES_IMAGE", message: `16 és ${String(settings.nas.pgDumpMajor)} közötti főverziójú hivatalos postgres image kell` })
    }
  }
  if (config.APP_IMAGE === config.BACKUP_IMAGE) {
    problems.push({ key: "BACKUP_IMAGE", message: "az APP_IMAGE és a BACKUP_IMAGE neve legyen különböző" })
  }
  for (const key of ["DATA_DIR", "BACKUP_DIR"] satisfies ("DATA_DIR" | "BACKUP_DIR")[]) {
    const path = config[key]
    if (path === config.NAS_DIR || config.NAS_DIR.startsWith(path + "/")) {
      problems.push({ key, message: "a csatolt mappa nem tartalmazhatja a NAS_DIR titkait" })
    }
  }
  return problems
}

// Names every unknown key, every missing key and every invalid value of the NAS settings.
export function validateNasConfig(values: ReadonlyMap<string, string>): NasValidation {
  const problems: EnvProblem[] = []
  for (const key of values.keys()) {
    if (!isNasKey(key)) problems.push({ key, message: "ismeretlen kulcs" })
  }
  for (const key of nasKeys) {
    if (key !== "ACCESS" && !values.has(key)) problems.push({ key, message: "hiányzik" })
  }
  const known = Object.fromEntries([...values].filter(([key]) => isNasKey(key)))
  const result = decode({ ACCESS: settings.nas.defaultAccess, ...known })
  if (Exit.isFailure(result)) {
    const error = result.cause.reasons.find((reason) => reason._tag === "Fail")?.error
    const issues = error === undefined ? [] : format(error.issue).issues
    for (const issue of issues) {
      const [first] = issue.path ?? []
      const key = typeof first === "object" ? String(first.key) : String(first)
      if (values.has(key)) problems.push({ key, message: `${issue.message}, kapott érték: ${values.get(key) ?? ""}` })
    }
    return { _tag: "Invalid", problems }
  }
  const cross = crossProblems(result.value)
  return problems.length + cross.length === 0
    ? { _tag: "Valid", config: result.value }
    : { _tag: "Invalid", problems: [...problems, ...cross] }
}
