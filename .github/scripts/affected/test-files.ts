import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, matchesGlob, relative } from "node:path"
import { checks, ci, command, decodeConfig, decodeDiscovery, planner, plannerTest, scriptName, testDirectories } from "../config.ts"
import inputs from "../test-inputs.json" with { type: "json" }
import { styleImports, themeList, themeRegistry } from "./style-inputs.ts"
import { rootChecks, rootTask } from "./root-checks.ts"
import { browserInputs, priorConfig, turboConfig } from "./turbo-inputs.ts"
import { renamedFiles, type CommitRange } from "./git-range.mts"

export interface Selection {
  owner: string
  file: string
  reasons: string[]
  historical?: string[]
}

export function declaredInput(path: string) {
  return Object.values(inputs).some(patterns => patterns.some(pattern => matchesGlob(path, pattern)))
}

const ciRoot = dirname(ci.controller.scripts) + "/"
const legacyRoot = dirname(dirname(ci.controller.legacyWorkflow)) + "/"
const ledger = ci.controller.scripts + "/test-inputs.json"
const formerCheck = "prototype"
const formerPackage = "docs/" + formerCheck

export async function readHyperWorkspaces() {
  const { default: hyper } = await import("../../../vendor/hyper.json", { with: { type: "json" } })
  return new Map(Object.entries(hyper.workspaces))
}

export function isInputPath(file: unknown): file is string {
  return typeof file === "string" && !!file && !file.includes("..")
}

function readInputs(text: string | undefined, path: string) {
  if (text === undefined) return inputs
  const value: unknown = JSON.parse(text)
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid " + path)
  const result = new Map<string, string[]>()
  for (const [pattern, files] of Object.entries(value)) {
    if (!pattern || !Array.isArray(files) || !files.length || new Set(files).size !== files.length ||
      !files.every(isInputPath)) {
      throw new Error("Invalid inputs for " + pattern)
    }
    result.set(pattern, files)
  }
  return Object.fromEntries(result)
}

// Read both graphs from the object database. Untracked output, ignored caches and
// edits to the checkout must never participate in module resolution.
function snapshot(root: string, revision: string, historical: boolean) {
  const git = (args: string[], input?: string) => execFileSync("git", args, {
    cwd: root, input, maxBuffer: planner.maxBufferBytes,
  })
  const paths = new Set(git(["ls-tree", "-rz", "--name-only", revision]).toString().split("\0").filter(Boolean))
  const tracked = (path: string) => historical && !paths.has(path) ? legacyRoot + path.slice(ciRoot.length) : path
  const settings = tracked(ci.controller.scripts + "/config.json")
  const inputPath = tracked(ledger)
  const oldRegistry = "packages/theme/config.json"
  const legacyThemes = historical && !paths.has(themeRegistry) && paths.has(oldRegistry)
  const registryPath = legacyThemes ? oldRegistry : themeRegistry
  const stylesheetRoot = legacyThemes ? dirname(oldRegistry) : "packages/theme-styles"
  const themeImport = legacyThemes ? "@easter-review-desk/theme/themes.css" : themeList
  const sources = [...paths].filter(path => path === settings || path === inputPath || historical && path === planner.lockfile
    || path === registryPath || /^(apps|packages)\/.*\.css$/u.test(path)
    || /^(apps|packages|vendor|scripts|[._]github)\/.*\.[cm]?[jt]sx?$/.test(path)
    || historical && path.startsWith(formerPackage + "/") && /\.[cm]?[jt]sx?$/u.test(path)
    || /^(apps|packages|vendor)\/[^/]+\/package\.json$/.test(path))
  const bytes = git(["cat-file", "--batch"], sources.map(path => revision + ":" + path + "\n").join(""))
  const code = new Map<string, string>()
  let offset = 0
  for (const path of sources) {
    const end = bytes.indexOf(10, offset)
    const size = Number(bytes.toString("utf8", offset, end).match(/ blob (\d+)$/)?.[1])
    if (!Number.isSafeInteger(size)) throw new Error("Cannot read dependency " + path)
    offset = end + size + 2
    code.set(path, bytes.toString("utf8", end + 1, offset - 1))
  }
  const lock = code.get(planner.lockfile)
  code.delete(planner.lockfile)
  return { paths, code, configuration: code.get(settings), inputPath, lock, registryPath, stylesheetRoot, themeImport }
}

// Bun's full scan folds dynamic import paths, but also runs macros. Treat a macro
// as an ordinary import when reading either Git tree. The pre-install plan never
// scans source files, so it must not need TypeScript to load this module.
async function staticSource(file: string, source: string) {
  if (!/\b(?:with|assert)\s*[{/]/.test(source)) return source
  const { default: ts } = await import("typescript")
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  let result = source
  for (const statement of tree.statements.toReversed()) {
    if (!ts.isImportDeclaration(statement)) continue
    const attributes = statement.attributes
    if (attributes?.elements.some(entry => entry.name.text === "type" &&
      ts.isStringLiteral(entry.value) && entry.value.text === "macro")) {
      result = result.slice(0, attributes.pos) + result.slice(attributes.end)
    }
  }
  return result
}

// Vite resolves against a private tree containing only tracked module names.
// No source from either commit needs to be evaluated to find its imports.
async function resolver(
  directory: string, code: Map<string, string>, packages: Map<string, string>, paths: ReadonlySet<string>,
) {
  const workspaces = new Set(packages.values())
  for (const file of paths) {
    // Vite resolves public assets by tracked name. Only package manifests need their contents.
    if (!code.has(file) && (file.endsWith("/package.json")
      || !workspaces.has(file.split("/").slice(0, 2).join("/")))) continue
    const path = join(directory, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, file.endsWith("/package.json") ? code.get(file) ?? "" : "")
  }
  for (const [name, folder] of packages) {
    const link = join(directory, "node_modules", name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(join(directory, folder), link)
  }
  const kit = join(import.meta.dirname, "../../../packages/test-kit")
  const vite: typeof import("../../../apps/web/node_modules/vite/dist/node/index.js") =
    await import(Bun.resolveSync("vite", Bun.resolveSync("vitest", kit)))
  const server = await vite.createServer({
    root: directory, configFile: false, envDir: false, logLevel: "silent",
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true }, ssr: { noExternal: true },
  })
  return {
    close: () => server.close(),
    resolve: async (id: string, importer: string) => {
      const result = await server.environments.ssr?.pluginContainer.resolveId(id, join(directory, importer))
      return result && relative(directory, result.id)
    },
  }
}

type Dependencies = ReadonlyMap<string, ReadonlyMap<string, string>>

function dependenciesOf(manifest: object) {
  const versions = new Map<string, string>()
  for (const section of ["dependencies", "devDependencies"]) {
    const entries: unknown = Reflect.get(manifest, section)
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) continue
    for (const [name, version] of Object.entries(entries)) {
      if (typeof version === "string") versions.set(name, version)
    }
  }
  return versions
}

const packageName = (path: string) => path.split("/").slice(0, path.startsWith("@") ? 2 : 1).join("/")

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && Object.hasOwn(value, key) ? Reflect.get(value, key) : undefined
}

function historicalDependency(lock: unknown, folder: string, name: string, version: string | undefined) {
  const workspace = field(field(lock, "workspaces"), folder)
  const pin = field(field(workspace, "dependencies"), name) ?? field(field(workspace, "devDependencies"), name)
  const packages = field(lock, "packages")
  const resolutions = packages && typeof packages === "object" ? Object.values(packages) : []
  if (!version || version !== pin || !resolutions.some((item: unknown) =>
    Array.isArray(item) && typeof item[0] === "string" && item[0].startsWith(name + "@") &&
    Bun.semver.satisfies(item[0].slice(name.length + 1), version))) {
    throw new Error("Missing historical lock entry for " + name + " in " + folder)
  }
}

// A deleted workspace has no local install. Another workspace may now
// depend on a different version, which cannot verify the historical pin.
function removedDependency(path: string, folder: string, prior: Dependencies, current: Dependencies) {
  const name = packageName(path)
  return prior.get(folder)?.has(name) === true && (!current.has(folder) || ![...current.values()].some(versions => versions.has(name)))
}

// A moved component can lose its old package-local install. Only reuse a
// surviving workspace's identical pin, and still resolve the entire subpath.
function movedDependency(path: string, folder: string, prior: Dependencies, current: Dependencies) {
  const name = packageName(path)
  const version = prior.get(folder)?.get(name)
  if (!version || !/^\d+\.\d+\.\d+$/u.test(version) || current.get(folder)?.has(name)) return
  for (const [owner, versions] of current) if (versions.get(name) === version) return owner
}

async function graph(root: string, revision: string, directory: string, current?: Dependencies) {
  const hyperWorkspaces = await readHyperWorkspaces()
  const historical = current !== undefined
  const { paths, code, configuration, inputPath, lock, registryPath, stylesheetRoot, themeImport } = snapshot(root, revision, historical)
  const rules = configuration === undefined ? planner : historical
    ? { ...planner, discovery: decodeDiscovery(configuration) }
    : decodeConfig(configuration).planner
  const { discovery } = rules
  const declared = readInputs(code.get(inputPath), inputPath)
  if (!historical && configuration && code.has(inputPath)) {
    for (const [consumer, patterns] of Object.entries(declared)) {
      for (const pattern of [consumer, ...patterns]) {
        if (!pattern.endsWith("/**") && ![...paths].some(path => matchesGlob(path, pattern))) throw new Error("Stale test input: " + pattern)
      }
    }
  }
  const tests = new Map<string, string>()
  const packages = new Map<string, string>()
  const dependencies = new Map<string, ReadonlyMap<string, string>>()
  const reverse = new Map<string, Set<string>>()
  const textReaders = new Map<string, Set<string>>()
  const edge = (consumer: string, input: string, edges = reverse) => {
    const dependents = edges.get(input) ?? new Set<string>()
    dependents.add(consumer)
    edges.set(input, dependents)
  }
  for (const [file, text] of code) {
    if (!file.endsWith("/package.json")) continue
    const manifest: unknown = JSON.parse(text)
    if (!manifest || typeof manifest !== "object" || !("name" in manifest) || typeof manifest.name !== "string") {
      throw new Error("Invalid workspace " + file)
    }
    // An older revision is read as it was, so only the current revision has to use the current scope.
    const external = file.startsWith("vendor/")
    const valid = external ? hyperWorkspaces.get(manifest.name) === dirname(file)
      : /^@easter-review-desk\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(manifest.name)
    if (!historical && !valid) throw new Error("Invalid workspace " + manifest.name)
    packages.set(manifest.name, dirname(file))
    dependencies.set(dirname(file), dependenciesOf(manifest))
  }
  // Each revision names its own workspace scope, so imports are matched against the scopes it declares.
  const scopes = new Set([...packages.keys()].map(name => name.split("/")[0]))
  const pending = new Set<string>()
  for (const [name, folder] of packages) {
    if (hyperWorkspaces.has(name)) continue
    const config = ["vitest.config.ts", "vite.config.ts"].map(path => join(folder, path)).find(path => paths.has(path))
    for (const file of code.keys()) {
      if (!file.startsWith(folder + "/") || !/\.(test|spec)\.[cm]?[jt]sx?$/.test(file)) continue
      const local = file.slice(folder.length + 1)
      const directories = testDirectories(folder, discovery)
      if (directories && !directories.some(dir => local.startsWith(dir + "/"))) continue
      if (!discovery.optIn.includes(file)) tests.set(file, name + "#test")
      pending.add(file)
      for (const input of ["bun.lock", folder + "/package.json", config]) {
        if (input) edge(file, input)
      }
    }
    if (config) pending.add(config)
  }
  if (!historical && configuration && code.has(inputPath)) {
    for (const file of discovery.optIn) {
      if (!pending.has(file)) throw new Error("Stale opt-in test: " + file)
    }
    for (const [folder, directories] of [
      ["apps/extension", discovery.extension], [ci.root.testKit, discovery.testKit],
      [ci.root.plannerTests, [discovery.affected.slice(ci.root.plannerTests.length + 1)]],
    ] as const) {
      for (const dir of directories) {
        const prefix = folder + "/" + dir + "/"
        if (![...tests.keys()].some(path => path.startsWith(prefix))) throw new Error("Stale test directory: " + prefix)
      }
    }
  }
  const scanner = new Bun.Transpiler({ loader: "ts" })
  const jsx = new Bun.Transpiler({ loader: "tsx" })
  const declarations = Object.entries(declared).map(([pattern, patterns]) => ({
    pattern, patterns, files: [...paths].filter(path => patterns.some(input => matchesGlob(path, input))),
  }))
  let priorLock: unknown
  let vite: Awaited<ReturnType<typeof resolver>> | undefined
  try {
    for (const file of pending) {
      const source = code.get(file)
      if (source === undefined || file.endsWith(".json")) continue
      const add = (input: string) => {
        edge(file, input)
        pending.add(input)
      }
      for (const { pattern, patterns, files } of declarations) {
        if (matchesGlob(file, pattern)) for (const input of files) {
          // Literal scans, entry resolution and suite discovery read text or names. A test that
          // executes the same module still follows its imports independently.
          const scans = pattern === "packages/theme/test/literals.test.ts" || pattern === "packages/i18n/test/cli.test.ts"
            || pattern === "packages/browser-inputs/src/suites.ts"
          if ((scans && !patterns.includes(input)) || pattern === "packages/test-kit/ci/browser/fixture-assets.test.ts") {
            edge(file, input, textReaders)
            continue
          }
          // Browser globs inventory source text. A named entry point runs its imports.
          const inventory = input.startsWith("packages/test-kit/browser/") && !patterns.includes(input)
          if (inventory || input.startsWith("docs/")) edge(file, input)
          else add(input)
        }
      }
      const imports = file.endsWith(".css")
        ? styleImports(source, path => paths.has(join(dirname(file), path))).map(path => ({ path }))
        : (file.endsWith("x") ? jsx : scanner).scan(await staticSource(file, source)).imports
      for (const { path } of imports) {
        if (path === themeImport) {
          const registry: unknown = JSON.parse(code.get(registryPath) ?? "{}")
          const themes = field(registry, "themes")
          if (!Array.isArray(themes) || !themes.length) throw new Error("Missing theme registry at " + revision)
          add(registryPath)
          for (const theme of themes) {
            const sheet = field(theme, "file")
            if (typeof sheet !== "string" || !paths.has(join(stylesheetRoot, sheet))) {
              throw new Error("Invalid theme stylesheet in " + registryPath + " at " + revision)
            }
            add(join(stylesheetRoot, sheet))
          }
          continue
        }
        let target = path
        if (path.startsWith("@/")) target = join(directory, file.split("/").slice(0, 2).join("/"), "src", path.slice(2))
        else if (scopes.has(path.split("/")[0])) {
          const name = path.split("/").slice(0, 2).join("/")
          const folder = packages.get(name)
          if (!folder) throw new Error("Unknown workspace " + name)
          edge(file, folder + "/package.json")
        } else if (!path.startsWith(".")) {
          // A deleted workspace or dependency has no install in HEAD. Keep traversing the
          // local imports, but external packages cannot contribute tracked edges.
          const folder = file.split("/").slice(0, 2).join("/")
          if (current && removedDependency(path, folder, dependencies, current)) {
            priorLock ??= Bun.JSONC.parse(lock ?? "{}")
            const name = packageName(path)
            historicalDependency(priorLock, folder, name, dependencies.get(folder)?.get(name))
            continue
          }
          const moved = current && movedDependency(path, folder, dependencies, current)
          try {
            Bun.resolveSync(path, join(import.meta.dirname, "../../..", moved ?? dirname(file)))
          } catch (cause) {
            throw new Error("Unresolved dependency " + path + " in " + file + " at " + revision, { cause })
          }
          continue
        }
        // The build embeds this generated JSON. Git trees contain its producer and source.
        if (file === "packages/hyper-transport/src/html/frame-document.ts" && path === "../../dist/html/frame-bootstrap.json") {
          const build = "packages/hyper-transport/build-frame.ts"
          const entry = "packages/hyper-transport/src/html/frame-bootstrap.ts"
          if (!paths.has(build) || !paths.has(entry)) throw new Error("Missing frame bootstrap input at " + revision)
          add(build)
          add(entry)
          continue
        }
        const direct = join(dirname(file), path)
        if (path.startsWith(".") && paths.has(direct)) {
          add(direct)
          continue
        }
        vite ??= await resolver(directory, code, packages, paths)
        const resolved = await vite.resolve(target, file)
        if (!resolved || !paths.has(resolved)) throw new Error("Unresolved dependency " + path + " in " + file + " at " + revision)
        add(resolved)
      }
    }
  } finally {
    await vite?.close()
  }
  const workspaceNames = new Map([...packages].map(([name, folder]) => [folder, name]))
  return { tests, reverse, textReaders, declared, rules, dependencies, paths, workspaceNames, configuration }
}

// Only the merge base can own a deleted input through its former npm check.
// A matching directory alone says nothing about whether the check existed.
function retiredCheck(configuration: string | undefined, prior: ReturnType<typeof turboConfig>) {
  if (!configuration) return
  const settings: unknown = JSON.parse(configuration)
  const name = field(field(settings, "checks"), formerCheck)
  const root = field(settings, "root")
  if (name !== formerCheck || field(root, "npm") !== "npm") return
  // Before Turbo cached root checks the runner read their steps directly.
  const cached = Object.keys(prior.tasks).some(task => task.startsWith(rootTask("")))
  if (cached && !prior.tasks[rootTask(name)]) return
  const folder = field(root, name)
  const steps = field(root, name + "Steps")
  if (folder === formerPackage && Array.isArray(steps) && steps.length > 0 &&
    steps.every(step => command(step) && (step[0] !== "run" || scriptName(step[1])))) return folder + "/"
}

function otherInputs(root: string, ancestor: string, current: ReadonlySet<string>, base: Awaited<ReturnType<typeof graph>>) {
  const prior = priorConfig(root, ancestor)
  const inputs = (graph: ReturnType<typeof turboConfig>) => [...new Set(Object.keys(graph.tasks)
    .filter(id => id.includes("#browser:"))
    .flatMap(id => browserInputs(graph, id)))]
  const browser = inputs(turboConfig(root))
  const removed = inputs(prior)
  // The registration check parses the source of each suite dependency.
  // Suite directories have their own ledger entry. Shared sources use exact paths or brace groups.
  const browserSource = (path: string, historical: boolean) => /^(?:apps|packages|scripts)\/.*\.(?:[cm]?[jt]sx?|css)$/u.test(path) &&
    (historical ? removed : browser).some(pattern => !pattern.includes("*") && matchesGlob(path, pattern))
  const directory = retiredCheck(base.configuration, prior)
  const deleted = (path: string) => !current.has(path) && base.paths.has(path)
  const retired = (path: string) => directory !== undefined && path.startsWith(directory) && deleted(path)
  const covered = (path: string) => rootChecks([path], []).some(id => id !== checks.affected) ||
    browser.some(pattern => matchesGlob(path, pattern)) ||
    (deleted(path) && removed.some(pattern => matchesGlob(path, pattern)))
  return { covered, retired, browserSource }
}

async function readGraph(root: string, revision: string, current?: Dependencies) {
  const directory = mkdtempSync(join(tmpdir(), "modules-"))
  try {
    return await graph(root, revision, realpathSync(directory), current)
  } finally {
    rmSync(directory, { force: true, recursive: true })
  }
}

export async function selectedFiles(root: string, range: CommitRange, changed: string[]): Promise<Selection[]> {
  const head = await readGraph(root, range.head)
  const ancestor = execFileSync("git", ["merge-base", range.base, range.head], { cwd: root, encoding: "utf8" }).trim()
  const base = await readGraph(root, ancestor, head.dependencies)
  const { covered, retired, browserSource } = otherInputs(root, ancestor, head.paths, base)
  const successors = [...base.tests.keys()].some(file => !head.tests.has(file))
    ? renamedFiles(root, { base: ancestor, head: range.head }) : new Map<string, string>()
  // A complete rewrite or a consolidation into an existing file can have
  // no similarity match. A reviewed mapping still requires a runnable test.
  for (const { previous, current } of head.rules.testSuccessors) {
    if (!base.tests.has(previous)) continue
    if (!head.tests.has(current) || head.tests.has(previous)) throw new Error("Missing test successor for " + previous)
    successors.set(previous, current)
  }
  const reasons = new Map<string, Map<string, boolean>>()
  for (const path of changed) {
    const workspace = base.workspaceNames.get(path.split("/").slice(0, 2).join("/"))
    const known = [head, base].some(tree => tree.tests.has(path) || tree.rules.discovery.optIn.includes(path) || tree.reverse.has(path) ||
      Object.values(tree.declared).some(patterns => patterns.some(pattern => matchesGlob(path, pattern))))
    // With --no-renames the deleted path still contributes historical edges.
    // The added path must independently pass the same classification.
    const replacement = ciRoot + path.slice(legacyRoot.length)
    const moved = path.startsWith(legacyRoot) && !head.paths.has(path) && !base.paths.has(replacement) &&
      head.paths.has(replacement) && changed.includes(replacement)
    const retiredInput = retired(path)
    const classified = known || covered(path) || moved || retiredInput
    if (classified && head.rules.noTestInputs.includes(path)) throw new Error("Consumed test input cannot be exempt: " + path)
    if (!classified && !head.rules.noTestInputs.includes(path)) {
      throw new Error("Unclassified test input " + path + ". Declare its consumer in " + ledger)
    }
    for (const { reverse, textReaders, tests, paths } of [head, base]) {
      const reached = new Set([path, ...(textReaders.get(path) ?? [])])
      if (paths.has(path) && browserSource(path, tests === base.tests)) reached.add("packages/browser-inputs/src/inputs.ts")
      for (const file of reached) {
        for (const consumer of reverse.get(file) ?? []) reached.add(consumer)
        if (!tests.has(file)) continue
        if (head.paths.has(file) && head.rules.discovery.optIn.includes(file)) continue
        const successor = head.tests.has(file) ? file : successors.get(file)
        if (!successor || !head.tests.has(successor)) throw new Error("Missing test successor for " + file)
        const inputs = reasons.get(successor) ?? new Map<string, boolean>()
        // Dropped workspace imports and inputs of a retired root check
        // still select their former readers. Any current reader wins.
        const folder = file.split("/").slice(0, 2).join("/")
        const dropped = workspace !== undefined && base.dependencies.get(folder)?.get(workspace)?.startsWith("workspace:") === true &&
          !head.dependencies.get(folder)?.has(workspace)
        const current = tests === head.tests || (!retiredInput && !dropped && tests.get(file) === head.tests.get(successor))
        inputs.set(path, current || inputs.get(path) === true)
        reasons.set(successor, inputs)
      }
    }
  }
  return [...head.tests].flatMap(([file, task]) => {
    const owner = plannerTest(file, head.rules.discovery) ? checks.affected : task
    const causes = reasons.get(file)
    if (!causes) return []
    const historical = [...causes].filter(([, current]) => !current).map(([path]) => path)
    return [{ file, owner, reasons: [...causes.keys()], ...(historical.length ? { historical } : {}) }]
  })
}
