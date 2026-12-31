import { Exit, Schema, SchemaIssue } from "effect"
import type { Settings } from "../settings.ts"
import type { EnvProblem } from "./env-file.ts"
import { bunImage, nasFields, nasKeys, isNasKey, type NasKey } from "./nas-fields.ts"

const nasSchema = Schema.Struct(nasFields)
export type NasConfig = typeof nasSchema.Type

const decode = Schema.decodeUnknownExit(nasSchema, { errors: "all", onExcessProperty: "error" })
const format = SchemaIssue.makeFormatterStandardSchemaV1()

export type NasValidation =
  | { readonly _tag: "Valid"; readonly config: NasConfig }
  | { readonly _tag: "Invalid"; readonly problems: readonly EnvProblem[] }

const issues = <A>(exit: Exit.Exit<A, Schema.SchemaError>) => {
  if (Exit.isSuccess(exit)) return []
  const error = exit.cause.reasons.find((reason) => reason._tag === "Fail")?.error
  return error === undefined ? [] : format(error.issue).issues
}

// The reason one value fails the check of its key, with the value; undefined when it passes.
export function fieldProblem(settings: Settings, key: NasKey, value: string): string | undefined {
  const [issue] = issues(Schema.decodeUnknownExit(key === "BUN_IMAGE" ? bunImage(settings) : nasFields[key])(value))
  return issue === undefined ? undefined : `${issue.message}, kapott érték: ${value === "" ? "(üres)" : value}`
}

function crossProblems(settings: Settings, config: NasConfig): EnvProblem[] {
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
  const contains = (parent: string, child: string) => parent === child || child.startsWith(parent + "/")
  if (!contains(config.DATA_DIR, config.NAS_DIR) && !contains(config.BACKUP_DIR, config.NAS_DIR) &&
      (contains(config.DATA_DIR, config.BACKUP_DIR) || contains(config.BACKUP_DIR, config.DATA_DIR))) {
    problems.push({ key: "BACKUP_DIR", message: "a DATA_DIR és a BACKUP_DIR nem fedheti egymást" })
  }
  for (const key of ["DATA_DIR", "BACKUP_DIR"] satisfies ("DATA_DIR" | "BACKUP_DIR")[]) {
    const path = config[key]
    if (contains(path, config.NAS_DIR)) {
      problems.push({ key, message: "a csatolt mappa nem tartalmazhatja a NAS_DIR titkait" })
    }
  }
  return problems
}

// Names every unknown key, every missing key and every invalid value of the complete NAS settings.
export function validateNasConfig(settings: Settings, values: ReadonlyMap<string, string>): NasValidation {
  const problems: EnvProblem[] = []
  for (const key of values.keys()) {
    if (!isNasKey(key)) problems.push({ key, message: "ismeretlen kulcs" })
  }
  for (const key of nasKeys) {
    const value = values.get(key)
    if (value === undefined) problems.push({ key, message: "hiányzik" })
    else {
      const problem = fieldProblem(settings, key, value)
      if (problem !== undefined) problems.push({ key, message: problem })
    }
  }
  const result = decode(Object.fromEntries(values))
  if (problems.length > 0 || Exit.isFailure(result)) return { _tag: "Invalid", problems }
  const cross = crossProblems(settings, result.value)
  return cross.length === 0 ? { _tag: "Valid", config: result.value } : { _tag: "Invalid", problems: cross }
}
