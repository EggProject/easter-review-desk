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
  const validList = listOrEmpty(valid)
  return (value): value is readonly T[] => validList(value) && value.length > 0
}

export function listOrEmpty<T>(valid: Guard<T>): Guard<readonly T[]> {
  return (value): value is readonly T[] => {
    if (!Array.isArray(value) || !value.every(valid)) return false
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
export const scriptName = matches(/^[a-z][a-z0-9:-]*$/u)
const fileName = matches(/^\w[\w.-]*$/u)
const bit = matches(/^[01]$/u)

export const folderName = matches(/^\w[\w-]*$/u)
export const filePattern = matches(/^(?:\w[\w-]*\/)*\*(?:\.[a-z0-9]+)+$/u)

export const command: Guard<readonly string[]> = (value): value is readonly string[] =>
  args(value) && name(value[0])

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

const validSkillTests = settings({
  folder: path, scripts: folderName, pattern: filePattern, inputs: list(path), command: name, arguments: fixed(["--test"]),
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
    browserSlots: positive,
    themeScreenSlots: positive,
    browserWorkers: settings({ host: positive, docker: positive, perJob: positive }),
    themeScreenFiles: list(matches(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.spec\.ts$/u)),
    workflow: fixed(".github/workflows/ci.yml"),
    legacyWorkflow: fixed("_github/workflows/ci.yml"),
    scripts: fixed(".github/scripts"),
    commitlint: fixed("commitlint.config.mjs"),
    selection: fixed(["--reverse", "--no-merges"]),
    inspection: fixed(["--no-renames", "--no-show-signature", "--no-notes", "-s", "--format=%B"]),
    squash: fixed(["--squash", "--match-head-commit"]),
    clean: fixed("--untracked-files=all"),
    frozen: fixed("--frozen-lockfile"),
    bare: fixed("--bare"),
    noTags: fixed("--no-tags"),
  }),
  planner: settings({
    testSuccessors: listOrEmpty(settings({ previous: path, current: path })),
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
  checks: settings({ typecheck: name, lint: name, quality: name, affected: name, skillTests: name }),
  root: settings({
    scripts: path, qualityDir: path, qualityFiles: list(path), ciDirs: list(path), warningPolicy: path,
    project: path, fixtures: path, testKit: path, plannerTests: path, compiler: command, linter: name,
    excludeFlag: matches(/^--ignore-pattern$/u), bun: name, qualityScript: scriptName, affectedScript: scriptName,
    npm: name, skillTests: validSkillTests,
  }),
  audit: settings({
    registry: matches(/^https:\/\/[\w.-]+(?:\/[\w.-]+)*\/$/u),
    npmLockFiles: list(fileName), bunLockFiles: list(fileName), uncheckedLockFiles: list(fileName),
    // Exact paths, never a pattern: a new lockfile can only be left out by name.
    excludedLockFiles: listOrEmpty(path),
    // Empty once every problem is repaired.
    exceptions: settings({
      lockFile: path, advisories: listOrEmpty(matches(/^GHSA(?:-[23456789cfghjmpqrvwx]{4}){3}$/u)),
    }),
    toleratedSeverities: fixed(["info", "low", "moderate"]),
    auditLevel: fixed("high"),
    vulnerablePackage: settings({ name, version: matches(/^\d+\.\d+\.\d+$/u) }),
    oldestNpm: matches(/^\d+\.\d+\.\d+$/u),
    environment: list(matches(/^[A-Z][A-Z_]*$/u)),
  }),
})

function distinct(values: readonly string[]) {
  if (new Set(values).size !== values.length) throw new Error("Conflicting CI settings")
}

function checkAudit(audit: typeof ci.audit) {
  const { npmLockFiles, bunLockFiles, uncheckedLockFiles, excludedLockFiles, exceptions } = audit
  distinct([...npmLockFiles, ...bunLockFiles, ...uncheckedLockFiles])
  distinct(excludedLockFiles)
  distinct(exceptions.advisories)
  distinct(audit.environment)
  if (excludedLockFiles.includes(exceptions.lockFile)) throw new Error("An excluded lockfile has exceptions")
  // Only bun audit can ignore an advisory by its identifier.
  if (!bunLockFiles.some(file => exceptions.lockFile === file || exceptions.lockFile.endsWith("/" + file))) {
    throw new Error("Only a lockfile of Bun can have exceptions")
  }
}

function checkDiscovery(discovery: typeof planner.discovery, testKitRoot: string, plannerRoot: string, historical = false) {
  const { extension, testKit, affected } = discovery
  for (const folders of [extension, [...testKit, ...discovery.optionalTestKit]]) {
    distinct(folders)
    if (folders.some(dir => folders.some(other => other.startsWith(dir + "/")))) {
      throw new Error("Overlapping test directories")
    }
  }
  const legacy = historical && testKit.some(dir => affected.startsWith(dir + "/"))
  if (!legacy && !affected.startsWith(plannerRoot + "/")) throw new Error("Unowned planner tests")
  distinct(discovery.optIn)
  for (const file of discovery.optIn) {
    if (!testKit.some(dir => file.startsWith(testKitRoot + "/" + dir + "/")) ||
      file.startsWith((legacy ? testKitRoot + "/" : "") + affected + "/") || !/\.(test|spec)\.[cm]?[jt]sx?$/u.test(file)) {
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
  if (c.themeScreenSlots > 4 || c.browserSlots > 4 ||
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
  const directories = [root.scripts, quality, `${quality}/${root.fixtures}`, root.testKit, root.plannerTests, ...root.ciDirs, root.skillTests.folder]
  const paths = [...files, ...directories]
  if (files.some((file) => directories.includes(file) || paths.some((entry) => entry.startsWith(`${file}/`)))) {
    throw new Error("Conflicting CI file and directory paths")
  }
  if (root.testKit === root.plannerTests || [root.testKit, root.plannerTests].some(folder =>
    !/^packages\/[a-z][a-z0-9-]*$/u.test(folder))) throw new Error("Invalid test workspaces")
  checkDiscovery(p.discovery, root.testKit, root.plannerTests)
  distinct(p.testSuccessors.map(entry => entry.previous))
  for (const { previous, current } of p.testSuccessors) {
    if (previous === current || ![previous, current].every(file => /\.(test|spec)\.[cm]?[jt]sx?$/u.test(file))) {
      throw new Error("Invalid test successor for " + previous)
    }
  }
  distinct(p.noTestInputs)
  distinct(root.skillTests.inputs)
  distinct(p.cloneFlags)
  distinct(root.ciDirs)
  distinct(root.qualityFiles)
  checkAudit(value.audit)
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
  checkDiscovery(prior.discovery, ci.root.testKit, ci.root.plannerTests, true)
  return prior.discovery
}

export function testDirectories(folder: string, discovery = planner.discovery) {
  if (folder === ci.root.testKit) return [...discovery.testKit, ...discovery.optionalTestKit]
  if (folder === ci.root.plannerTests) return [discovery.affected.slice(folder.length + 1)]
  if (folder === "apps/extension") return discovery.extension
  return undefined
}

export function testIncludes(folder: string) {
  return testDirectories(folder)?.map(dir => dir + "/**/*.{test,spec}.?(c|m)[jt]s?(x)")
}

export function plannerTest(file: string, discovery = planner.discovery) {
  return file.startsWith(discovery.affected + "/")
}
