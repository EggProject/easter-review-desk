import { readFileSync } from "node:fs"

type Guard<T> = (value: unknown) => value is T

type Fields<T> = { [K in keyof T]: Guard<T[K]> }

export function object<T extends object>(fields: Fields<T>, report?: (message: string) => void): Guard<Readonly<T>> {
  return (value): value is Readonly<T> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false
    for (const key in fields) {
      if (!Object.hasOwn(value, key) || !fields[key](Reflect.get(value, key))) {
        report?.(`Invalid or missing CI setting: ${key}`)
        return false
      }
    }
    const extra = Object.keys(value).find((key) => !Object.hasOwn(fields, key))
    if (extra !== undefined) {
      report?.(`Unknown CI setting: ${extra}`)
      return false
    }
    Object.freeze(value)
    return true
  }
}

export function list<T>(valid: Guard<T>): Guard<readonly T[]> {
  return (value): value is readonly T[] => {
    if (!Array.isArray(value) || !value.length || !value.every(valid)) return false
    Object.freeze(value)
    return true
  }
}

export function matches(pattern: RegExp): Guard<string> {
  return (value): value is string => typeof value === "string" && pattern.test(value)
}

export const positive: Guard<number> = (value): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
const name = matches(/^[a-z][a-z0-9-]*$/u)
const path = matches(/^(?!-)(?!\.{1,2}(?:\/|$))[\w.-]+(?:\/(?!\.{1,2}(?:\/|$))[\w.-]+)*$/u)
const args = list(matches(/^[\w.:-]+$/u))
const script = matches(/^[a-z][a-z0-9:-]*$/u)
const bit = matches(/^[01]$/u)

export const command: Guard<readonly string[]> = (value): value is readonly string[] =>
  args(value) && name(value[0])

export const prototypeStep: Guard<readonly string[]> = (value): value is readonly string[] =>
  command(value) && (value[0] !== "run" || script(value[1]))

export function fixed<const T extends string | readonly string[]>(expected: T): Guard<T> {
  return (value): value is T => JSON.stringify(value) === JSON.stringify(expected) && Object.isFrozen(Object.freeze(value))
}

export const delay: Guard<number> = (value): value is number => positive(value) && value <= 2 ** 31 - 1
export const count: Guard<number> = (value): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2 ** 31 - 1

function settings<T extends object>(fields: Fields<T>) {
  return object(fields, message => { throw new Error(message) })
}

const validDiscovery = settings({
  optIn: list(path), extension: list(path), testKit: list(path), optionalTestKit: list(path), affected: path,
})

const valid = settings({
  controller: settings({
    repository: matches(/^[A-Za-z0-9][\w-]*\/[A-Za-z0-9][\w.-]*$/u),
    host: fixed("github.com"),
    branch: fixed("main"),
    remote: name,
    state: path,
    lock: path,
    guard: path,
    approval: path,
    bootstrap: matches(/^[0-9a-f]{40}$/u),
    readDelaysMs: list(delay),
    mergeRetries: count,
    mergeDelayMs: delay,
    historyDepth: count,
    browserSlots: positive,
    themeScreenSlots: positive,
    browserWorkers: settings({ host: positive, docker: positive, perJob: positive }),
    themeScreenFiles: list(matches(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.spec\.ts$/u)),
    workflow: fixed(".github/workflows/ci.yml"),
    legacyWorkflow: fixed("_github/workflows/ci.yml"),
    scripts: fixed(".github/scripts"),
    releasePaths: fixed([".github/workflows/release.yml", "_github/workflows/release.yml"]),
    phases: fixed(["github-release", "release-pr"]),
    manifest: fixed(".release-please-manifest.json"),
    releaseConfig: fixed("release-please-config.json"),
    changelog: fixed("CHANGELOG.md"),
    pendingLabel: matches(/^[\w-]+: [\w-]+$/u),
    releaseApp: fixed("eggproject-release"),
    releasePackage: fixed("release-please"),
    releaseBin: fixed("./build/src/bin/release-please.js"),
    commitlint: fixed("commitlint.config.mjs"),
    selection: fixed(["--reverse", "--no-merges"]),
    inspection: fixed(["--no-renames", "--no-show-signature", "--no-notes", "-s", "--format=%B"]),
    squash: fixed(["--squash", "--match-head-commit"]),
    clean: fixed("--untracked-files=all"),
    frozen: fixed("--frozen-lockfile"),
    ignoreScripts: fixed("--ignore-scripts"),
    bare: fixed("--bare"),
    noTags: fixed("--no-tags"),
    hostname: fixed("--hostname"),
    repoUrl: fixed("--repo-url"),
    target: fixed("--target-branch"),
    configFile: fixed("--config-file"),
    manifestFile: fixed("--manifest-file"),
    head: fixed("--head"),
  }),
  planner: settings({
    noTestInputs: list(path),
    discovery: validDiscovery,
    maxBrowserGroups: positive, maxHostedBrowserGroups: positive, maxHostedVerificationGroups: positive,
    hostedBrowserTestsPerGroup: positive,
    themeScreenShards: positive, maxBufferBytes: positive, selectionFlag: matches(/^--selection$/u), planFlag: matches(/^--plan$/u),
    manifest: path, lockfile: path, graph: path, additionalGlobals: list(path),
    // These names are public environment interfaces. Never redirect process lookups to arbitrary variables.
    turboOverride: matches(/^TURBO_BIN$/u), localTurbo: path, turboPackage: name,
    baseVariable: matches(/^TURBO_SCM_BASE$/u), headVariable: matches(/^TURBO_SCM_HEAD$/u),
    telemetry: settings({ TURBO_TELEMETRY_DISABLED: bit, DO_NOT_TRACK: bit }),
    affectedFlag: matches(/^--affected$/u), onlyFlag: matches(/^--only$/u),
    cloneFlags: list(matches(/^--(?:shared|no-checkout)$/u)),
  }),
  bunx: name,
  checks: settings({ typecheck: name, lint: name, quality: name, affected: name, prototype: name }),
  root: settings({
    scripts: path, qualityDir: path, qualityFiles: list(path), ciDirs: list(path), warningPolicy: path,
    project: path, fixtures: path, testKit: path, prototype: path, compiler: command, linter: name,
    excludeFlag: matches(/^--ignore-pattern$/u), bun: name, qualityScript: script, affectedScript: script,
    npm: name, prototypeSteps: list(prototypeStep),
  }),
})

function distinct(values: readonly string[]) {
  if (new Set(values).size !== values.length) throw new Error("Conflicting CI settings")
}

function checkDiscovery(discovery: typeof planner.discovery, testKitRoot: string) {
  const { extension, testKit, affected } = discovery
  for (const folders of [extension, [...testKit, ...discovery.optionalTestKit]]) {
    distinct(folders)
    if (folders.some(dir => folders.some(other => other.startsWith(dir + "/")))) {
      throw new Error("Overlapping test directories")
    }
  }
  if (!testKit.some(dir => affected.startsWith(dir + "/"))) throw new Error("Unowned planner tests")
  distinct(discovery.optIn)
  for (const file of discovery.optIn) {
    if (!testKit.some(dir => file.startsWith(testKitRoot + "/" + dir + "/")) ||
      file.startsWith(testKitRoot + "/" + affected + "/") || !/\.(test|spec)\.[cm]?[jt]sx?$/u.test(file)) {
      throw new Error("Invalid opt-in test: " + file)
    }
  }
}

export function decodeConfig(source: string) {
  const value: unknown = JSON.parse(source)
  if (!valid(value)) throw new Error("Invalid CI configuration")
  const { planner: p, root, checks } = value
  const c = value.controller
  // Lock recovery removes its staging paths. SQLite owns the guard's sidecar files.
  const stateFiles = [c.lock, c.lock + ".next", c.lock + ".retired", c.approval,
    c.guard, c.guard + "-journal", c.guard + "-wal", c.guard + "-shm"]
  distinct(stateFiles)
  if (stateFiles.some(file => stateFiles.some(other => other.startsWith(file + "/")))) {
    throw new Error("Conflicting controller state paths")
  }
  distinct(c.themeScreenFiles)
  if (c.themeScreenSlots > 4 || c.browserSlots > 4 || c.historyDepth === 0 ||
    !Number.isSafeInteger(c.mergeRetries * c.mergeDelayMs)) throw new Error("Invalid controller limits")
  const { host, docker, perJob } = c.browserWorkers
  if (Math.min(host, docker) < Math.max(c.browserSlots, c.themeScreenSlots, perJob)) {
    throw new Error("Insufficient browser worker capacity")
  }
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
  checkDiscovery(p.discovery, root.testKit)
  distinct(p.noTestInputs)
  distinct(p.cloneFlags)
  distinct(root.ciDirs)
  distinct(root.qualityFiles)
  return value
}

export const ci = decodeConfig(readFileSync(new URL("./config.json", import.meta.url), "utf8"))
export const { controller, planner, checks } = ci
export const { telemetry } = planner

// Only the discovery rules of a merge base participate in the current graph.
// Older revisions can predate configurable discovery or contain retired CI settings.
export function decodeDiscovery(source: string) {
  const value: unknown = JSON.parse(source)
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid CI configuration")
  if (!("planner" in value)) return planner.discovery
  const prior = value.planner
  if (!prior || typeof prior !== "object" || Array.isArray(prior)) throw new Error("Invalid CI planner")
  if (!("discovery" in prior)) return planner.discovery
  if (!validDiscovery(prior.discovery)) throw new Error("Invalid CI discovery")
  checkDiscovery(prior.discovery, ci.root.testKit)
  return prior.discovery
}

export function testDirectories(folder: string, discovery = planner.discovery) {
  if (folder === ci.root.testKit) return [...discovery.testKit, ...discovery.optionalTestKit]
  if (folder === "apps/extension") return discovery.extension
  return undefined
}

export function testIncludes(folder: string) {
  return testDirectories(folder)?.map(dir => dir + "/**/*.{test,spec}.?(c|m)[jt]s?(x)")
}

export function plannerTest(file: string, discovery = planner.discovery) {
  return file.startsWith(ci.root.testKit + "/" + discovery.affected + "/")
}
