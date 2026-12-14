import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { Effect } from "effect"

const workspaceRoot = resolve(import.meta.dirname, "../../../..")
export const turboBin = join(workspaceRoot, "node_modules", ".bin", "turbo")
const selectScript = join(workspaceRoot, ".github", "scripts", "affected", "select.ts")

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
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8" })
  if (result.error !== undefined) {
    throw new Error(`could not run ${command}`, { cause: result.error })
  }
  return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr }
}

interface PackageDefinition {
  readonly name: string
  readonly path: string
  readonly dependencies: readonly string[]
  readonly devDependencies: readonly string[]
}

const contract = "@easter-review-desk-mcp/contract"
const markEngine = "@easter-review-desk-mcp/mark-engine"
const testKit = "@easter-review-desk-mcp/test-kit"
const web = "@easter-review-desk-mcp/web"
const server = "@easter-review-desk-mcp/server"
const mcp = "@easter-review-desk-mcp/mcp"
const extension = "@easter-review-desk-mcp/extension"

const packages: readonly PackageDefinition[] = [
  { name: contract, path: "packages/contract", dependencies: [], devDependencies: [] },
  { name: markEngine, path: "packages/mark-engine", dependencies: [], devDependencies: [] },
  { name: testKit, path: "packages/test-kit", dependencies: [], devDependencies: [] },
  { name: web, path: "apps/web", dependencies: [contract, markEngine], devDependencies: [] },
  { name: server, path: "apps/server", dependencies: [contract], devDependencies: [testKit, web] },
  { name: mcp, path: "apps/mcp", dependencies: [contract], devDependencies: [testKit] },
  { name: extension, path: "docs/extension/product", dependencies: [contract, markEngine], devDependencies: [] },
]

export const fixtureWorkspaces: readonly string[] = packages.map((definition) => definition.path)

function dependencyMap(names: readonly string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, "workspace:*"]))
}

function manifestFor(definition: PackageDefinition): unknown {
  return {
    name: definition.name,
    private: true,
    scripts: {
      build: `echo build ${definition.name}`,
      lint: `echo lint ${definition.name}`,
      test: `echo test ${definition.name}`,
      typecheck: `echo typecheck ${definition.name}`,
    },
    ...(definition.dependencies.length > 0 ? { dependencies: dependencyMap(definition.dependencies) } : {}),
    ...(definition.devDependencies.length > 0
      ? { devDependencies: dependencyMap(definition.devDependencies) }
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
    "package.json",
    JSON.stringify(
      {
        private: true,
        packageManager: "bun@1.4.5",
        workspaces: fixtureWorkspaces,
      },
      null,
      2,
    ),
  )
  writeFile(root, "turbo.json", readFileSync(join(workspaceRoot, "turbo.json"), "utf8"))
  writeFile(root, "tsconfig.base.json", "{}\n")
  writeFile(root, "eslint.config.mjs", "export default []\n")

  for (const definition of packages) {
    writeFile(root, `${definition.path}/package.json`, JSON.stringify(manifestFor(definition), null, 2))
    writeFile(root, `${definition.path}/src/index.ts`, "export {}\n")
  }

  writeFile(root, "docs/prototype/src/assets/samples/skeleton-load.mp4", "sample\n")
  writeFile(root, "docs/evidence/issue-1/shot.png", "picture\n")
  writeFile(root, "scripts/quality/empty.ts", "export {}\n")
  writeFile(root, "scripts/quality/run.ts", "export {}\n")
  writeFile(root, "scripts/browser/index.ts", "export {}\n")
  writeFile(root, ".github/workflows/ci.yml", "name: CI\n")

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
    TURBO_BIN: turboBin,
    TURBO_TELEMETRY_DISABLED: "1",
    DO_NOT_TRACK: "1",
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
