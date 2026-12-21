import { isRecord } from "../../src/guards.ts"
import { ci, planner, telemetry } from "../../../../_github/scripts/config.ts"
import { execFile, execFileSync, spawnSync } from "node:child_process"
import { constants, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { beforeAll } from "vitest"
import { Effect } from "effect"

import { workspaceRoot } from "./workspace.ts"

export { workspaceRoot }
export let turboBin: string
const selectScript = join(workspaceRoot, "_github", "scripts", "affected", "select.ts")

const gitIdentity = [
  "-c",
  "user.name=affected-test",
  "-c",
  "user.email=affected@example.invalid",
  "-c",
  "commit.gpgsign=false",
]

interface CommandResult {
  readonly status: number
  readonly stdout: string
  readonly stderr: string
}

export function run(
  command: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): CommandResult {
  const commandEnv = command === "bun" && args[0] === "install"
    ? { ...env, BUN_INSTALL_CACHE_DIR: join(cwd, ".git", "bun-cache") }
    : env
  const result = spawnSync(command, args, { cwd, env: commandEnv, encoding: "utf8" })
  if (result.error !== undefined) {
    throw new Error(`could not run ${command}`, { cause: result.error })
  }
  return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr }
}

interface PackageDefinition {
  readonly name: string
  readonly path: string
  readonly scripts: readonly string[]
  readonly dependencies: Readonly<Record<string, string>>
  readonly devDependencies: Readonly<Record<string, string>>
}

export function isStringEntry(entry: [string, unknown]): entry is [string, string] {
  return typeof entry[1] === "string"
}

export function stringEntries(value: unknown): ReadonlyArray<[string, string]> {
  if (!isRecord(value)) {
    return []
  }
  return Object.entries(value).filter(isStringEntry)
}

function workspaceVersions(value: unknown): Record<string, string> {
  return Object.fromEntries(stringEntries(value).filter(([, version]) => version.startsWith("workspace:")))
}

interface RootManifest {
  readonly workspaces: readonly string[]
  readonly packageManager: string
}

function readRootManifest(): RootManifest {
  const parsed: unknown = JSON.parse(readFileSync(join(workspaceRoot, planner.manifest), "utf8"))
  if (
    !isRecord(parsed) ||
    !Array.isArray(parsed.workspaces) ||
    !parsed.workspaces.every((entry) => typeof entry === "string") ||
    typeof parsed.packageManager !== "string"
  ) {
    throw new Error("the root manifest has no workspace list or package manager")
  }
  return { workspaces: parsed.workspaces, packageManager: parsed.packageManager }
}

function readPackageDefinition(path: string): PackageDefinition {
  const parsed: unknown = JSON.parse(readFileSync(join(workspaceRoot, path, planner.manifest), "utf8"))
  if (!isRecord(parsed) || typeof parsed.name !== "string" || !isRecord(parsed.scripts)) {
    throw new Error(`${path}: the manifest has no package name or scripts`)
  }
  return {
    name: parsed.name,
    path,
    scripts: Object.keys(parsed.scripts),
    dependencies: workspaceVersions(parsed.dependencies),
    devDependencies: workspaceVersions(parsed.devDependencies),
  }
}

const rootManifest = readRootManifest()

const packages: readonly PackageDefinition[] = rootManifest.workspaces.map(readPackageDefinition)

export const fixtureWorkspaces: readonly string[] = packages.map((definition) => definition.path)

function manifestFor(definition: PackageDefinition): unknown {
  return {
    name: definition.name,
    private: true,
    scripts: Object.fromEntries(
      definition.scripts.map((script) => [script, `echo ${script} ${definition.name}`]),
    ),
    ...(Object.keys(definition.dependencies).length > 0 ? { dependencies: definition.dependencies } : {}),
    ...(Object.keys(definition.devDependencies).length > 0
      ? { devDependencies: definition.devDependencies }
      : {}),
  }
}

export interface Fixture {
  readonly root: string
  readonly head: string
  write(path: string, content: string): void
  append(path: string, content: string): void
  commit(message: string): string
  git(...args: readonly string[]): string
  remove(): void
}

function writeFile(root: string, path: string, content: string): void {
  const target = join(root, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

function gitIn(root: string, args: readonly string[]): string {
  const result = run("git", args, root)
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`)
  }
  return result.stdout.trim()
}

// Build the immutable workspace history once. Each test still edits and
// compares its own repository, including its own index and Turbo cache.
let seed: string
let seedHead: string
beforeAll(() => {
  turboBin = execFileSync(join(workspaceRoot, planner.localTurbo), ["bin"], {
    cwd: workspaceRoot, encoding: "utf8", env: { ...process.env, ...telemetry },
  }).trim()
  seed = mkdtempSync(join(tmpdir(), "affected-seed-"))
  try {
    initialize(seed)
    seedHead = gitIn(seed, ["rev-parse", "HEAD"])
  } catch (error) {
    rmSync(seed, { recursive: true, force: true })
    throw error
  }
  return () => { rmSync(seed, { recursive: true, force: true }) }
})

function initialize(root: string) {
  writeFile(root, ".gitignore", "node_modules/\n.turbo/\n")
  writeFile(
    root,
    planner.manifest,
    JSON.stringify(
      {
        private: true,
        packageManager: rootManifest.packageManager,
        workspaces: rootManifest.workspaces,
      },
      null,
      2,
    ),
  )
  writeFile(root, planner.graph, readFileSync(join(workspaceRoot, planner.graph), "utf8"))
  writeFile(root, "tsconfig.base.json", "{}\n")
  writeFile(root, "eslint.config.mjs", "export default []\n")

  for (const definition of packages) {
    writeFile(root, `${definition.path}/${planner.manifest}`, JSON.stringify(manifestFor(definition), null, 2))
    writeFile(root, `${definition.path}/src/index.ts`, "export {}\n")
  }

  writeFile(root, `${ci.root.prototype}/src/assets/samples/skeleton-load.mp4`, "sample\n")
  writeFile(root, "docs/evidence/issue-1/shot.png", "picture\n")
  writeFile(root, `${ci.root.scripts}/${ci.root.qualityDir}/empty.ts`, "export {}\n")
  writeFile(root, `${ci.root.scripts}/${ci.root.qualityDir}/run.ts`, "export {}\n")
  writeFile(root, `${ci.root.scripts}/browser/index.ts`, "export {}\n")
  writeFile(root, "_github/workflows/ci.yml", "name: CI\n")

  gitIn(root, ["init", "-q"])

  const lock = run("bun", ["install", "--lockfile-only"], root)
  if (lock.status !== 0) {
    throw new Error(`could not create the fixture lockfile: ${lock.stderr}`)
  }
  gitIn(root, [...gitIdentity, "add", "-A"])
  gitIn(root, [...gitIdentity, "commit", "-m", "lock"])
}

function createFixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), "affected-"))
  cpSync(seed, root, { recursive: true, mode: constants.COPYFILE_FICLONE })
  const commit = (message: string): string => {
    gitIn(root, [...gitIdentity, "add", "-A"])
    gitIn(root, [...gitIdentity, "commit", "-m", message])
    return gitIn(root, ["rev-parse", "HEAD"])
  }

  return {
    root,
    head: seedHead,
    write: (path, content) => { writeFile(root, path, content) },
    append: (path, content) => {
      writeFileSync(join(root, path), `${readFileSync(join(root, path), "utf8")}${content}`)
    },
    commit,
    git: (...args) => gitIn(root, args),
    remove: () => {
      rmSync(root, { recursive: true, force: true })
    },
  }
}

interface SelectionRun extends CommandResult {
  readonly tasks: string[]
  readonly checks: string[]
  readonly install: string | undefined
}

function linesOf(output: string): string[] {
  return output.split("\n").filter((line) => line !== "")
}

export function select(root: string, args: readonly string[], temp = process.env.TMPDIR): SelectionRun {
  const result = run("bun", [selectScript, ...args], root, {
    ...process.env,
    TMPDIR: temp,
    [planner.turboOverride]: turboBin,
    ...telemetry,
  })
  return selection(result)
}

function selection(result: CommandResult): SelectionRun {
  const lines = linesOf(result.stdout)
  return {
    ...result,
    tasks: lines.filter((line) => line.startsWith("task ")).map((line) => line.slice("task ".length)),
    checks: lines.filter((line) => line.startsWith("check ")).map((line) => line.slice("check ".length)),
    install: lines.find((line) => line.startsWith("install "))?.slice("install ".length),
  }
}

// Each invocation settles on process exit, including failures, before fixture cleanup.
function invoke(root: string, script: string, ...args: string[]) {
  return new Promise<CommandResult>((resolve) => {
    execFile("bun", [script, ...args], {
      cwd: root, env: { ...process.env, [planner.turboOverride]: turboBin, ...telemetry },
    }, (error, stdout, stderr) => {
      const status = error === null ? 0 : typeof error.code === "number" ? error.code : 1
      resolve({ status, stdout, stderr: stderr || error?.message || "" })
    })
  })
}

export function selectAsync(root: string, base: string, head: string) {
  return invoke(root, selectScript, planner.selectionFlag, base, head).then(selection)
}

export function planConsumers(root: string, base: string, head: string) {
  return Promise.all([
    invoke(root, selectScript, planner.planFlag, base, head).then(selection),
    selectAsync(root, base, head),
    invoke(root, join(dirname(selectScript), "browser-plan.ts"), base, head),
  ])
}

export const scopedFixture = Effect.acquireRelease(
  Effect.sync(createFixture),
  fixture => Effect.sync(() => { fixture.remove() }),
)

export function withFixtureEffect(use: (fixture: Fixture) => void | Promise<void>): Effect.Effect<void> {
  return Effect.scoped(Effect.flatMap(scopedFixture, fixture => Effect.promise(async () => use(fixture))))
}
