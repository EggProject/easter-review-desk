import { readFileSync } from "node:fs"

type Guard<T> = (value: unknown) => value is T

function object<T extends object>(fields: { [K in keyof T]: Guard<T[K]> }): Guard<Readonly<T>> {
  return (value): value is Readonly<T> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false
    for (const key in fields) {
      if (!Object.hasOwn(value, key) || !fields[key](Reflect.get(value, key))) {
        throw new Error(`Invalid or missing CI setting: ${key}`)
      }
    }
    const extra = Object.keys(value).find((key) => !Object.hasOwn(fields, key))
    if (extra !== undefined) throw new Error(`Unknown CI setting: ${extra}`)
    Object.freeze(value)
    return true
  }
}

function list<T>(valid: Guard<T>): Guard<readonly T[]> {
  return (value): value is readonly T[] => {
    if (!Array.isArray(value) || !value.length || !value.every(valid)) return false
    Object.freeze(value)
    return true
  }
}

function matches(pattern: RegExp): Guard<string> {
  return (value): value is string => typeof value === "string" && pattern.test(value)
}

const positive: Guard<number> = (value): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
const name = matches(/^[a-z][a-z0-9-]*$/u)
const path = matches(/^(?!-)(?!\.{1,2}(?:\/|$))[\w.-]+(?:\/(?!\.{1,2}(?:\/|$))[\w.-]+)*$/u)
const args = list(matches(/^[\w.:-]+$/u))
const script = matches(/^[a-z][a-z0-9:-]*$/u)
const bit = matches(/^[01]$/u)

const command: Guard<readonly string[]> = (value): value is readonly string[] =>
  args(value) && name(value[0])

const prototypeStep: Guard<readonly string[]> = (value): value is readonly string[] =>
  command(value) && (value[0] !== "run" || script(value[1]))

const valid = object({
  planner: object({
    maxBrowserGroups: positive, maxBufferBytes: positive, planFlag: matches(/^--plan$/u),
    manifest: path, lockfile: path, graph: path, additionalGlobals: list(path),
    // These names are public environment interfaces. Never redirect process lookups to arbitrary variables.
    turboOverride: matches(/^TURBO_BIN$/u), localTurbo: path, turboPackage: name,
    baseVariable: matches(/^TURBO_SCM_BASE$/u), headVariable: matches(/^TURBO_SCM_HEAD$/u),
    telemetry: object({ TURBO_TELEMETRY_DISABLED: bit, DO_NOT_TRACK: bit }),
    affectedFlag: matches(/^--affected$/u), onlyFlag: matches(/^--only$/u),
    cloneFlags: list(matches(/^--(?:shared|no-checkout)$/u)),
  }),
  bunx: name,
  checks: object({ typecheck: name, lint: name, quality: name, affected: name, prototype: name }),
  root: object({
    scripts: path, qualityDir: path, qualityFiles: list(path), ciDirs: list(path), warningPolicy: path,
    project: path, fixtures: path, testKit: path, prototype: path, compiler: command, linter: name,
    excludeFlag: matches(/^--ignore-pattern$/u), bun: name, qualityScript: script, affectedScript: script,
    npm: name, prototypeSteps: list(prototypeStep),
  }),
})

function distinct(values: readonly string[]) {
  if (new Set(values).size !== values.length) throw new Error("Conflicting CI settings")
}

export function decodeConfig(source: string) {
  const value: unknown = JSON.parse(source)
  if (!valid(value)) throw new Error("Invalid CI configuration")
  const { planner: p, root, checks } = value
  distinct(Object.values(checks))
  const quality = `${root.scripts}/${root.qualityDir}`
  const globals = [p.graph, p.manifest, p.lockfile, ...p.additionalGlobals]
  distinct(globals)
  const files = [...globals, p.localTurbo, ...root.qualityFiles, `${root.scripts}/${root.warningPolicy}`, `${quality}/${root.project}`]
  const directories = [root.scripts, quality, `${quality}/${root.fixtures}`, root.testKit, root.prototype, ...root.ciDirs]
  const paths = [...files, ...directories]
  if (files.some((file) => directories.includes(file) || paths.some((entry) => entry.startsWith(`${file}/`)))) {
    throw new Error("Conflicting CI file and directory paths")
  }
  distinct(p.cloneFlags)
  distinct(root.ciDirs)
  distinct(root.qualityFiles)
  return value
}

export const ci = decodeConfig(readFileSync(new URL("./config.json", import.meta.url), "utf8"))
export const { planner, checks } = ci
export const { telemetry } = planner
