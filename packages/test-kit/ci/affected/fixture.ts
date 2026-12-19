import { ci, planner, telemetry } from "../../../../_github/scripts/config.ts"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { Effect } from "effect"

export const workspaceRoot = resolve(import.meta.dirname, "../../../..")
export const turboBin = join(workspaceRoot, planner.localTurbo)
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function stringEntries(value: unknown): ReadonlyArray<[string, string]> {
  if (!isRecord(value)) {
    return []
  }
  return Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string")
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

function createFixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), "affected-"))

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
  gitIn(root, [...gitIdentity, "add", "-A"])
  gitIn(root, [...gitIdentity, "commit", "-m", "setup"])

  const lock = run("bun", ["install", "--lockfile-only"], root)
  if (lock.status !== 0) {
    throw new Error(`could not create the fixture lockfile: ${lock.stderr}`)
  }
  gitIn(root, [...gitIdentity, "add", "-A"])
  gitIn(root, [...gitIdentity, "commit", "-m", "lock"])

  const commit = (message: string): string => {
    gitIn(root, [...gitIdentity, "add", "-A"])
    gitIn(root, [...gitIdentity, "commit", "-m", message])
    return gitIn(root, ["rev-parse", "HEAD"])
  }

  return {
    root,
    head: gitIn(root, ["rev-parse", "HEAD"]),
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

export function select(root: string, args: readonly string[]): SelectionRun {
  const result = run("bun", [selectScript, ...args], root, {
    ...process.env,
    [planner.turboOverride]: turboBin,
    ...telemetry,
  })
  const lines = linesOf(result.stdout)
  return {
    ...result,
    tasks: lines.filter((line) => line.startsWith("task ")).map((line) => line.slice("task ".length)),
    checks: lines.filter((line) => line.startsWith("check ")).map((line) => line.slice("check ".length)),
    install: lines.find((line) => line.startsWith("install "))?.slice("install ".length),
  }
}

function withFixture(use: (fixture: Fixture) => void): void {
  const fixture = createFixture()
  try {
    use(fixture)
  } finally {
    fixture.remove()
  }
}

export function withFixtureEffect(use: (fixture: Fixture) => void): Effect.Effect<void> {
  return Effect.sync(() => {
    withFixture(use)
  })
}
