import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tempFolder } from "../../src/effect/temp-folder.ts"
import { workspaceRoot } from "../affected/workspace.ts"
import { run } from "./process-fixture.ts"

const environment = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }

// A checkout with the real hook settings and tools. Its own typecheck script stands in for the workspace check.
function checkout(folder: string) {
  const root = join(folder, "work")
  mkdirSync(join(root, "packages/test-kit"), { recursive: true })
  for (const path of ["lefthook.yml", "commitlint.config.mjs", "eslint.config.mjs", ".agents/config/commit-scopes.json"]) {
    cpSync(join(workspaceRoot, path), join(root, path))
  }
  for (const path of ["node_modules", "packages/i18n", "packages/test-kit/node_modules"]) {
    symlinkSync(join(workspaceRoot, path), join(root, path))
  }
  writeFileSync(join(root, "package.json"), JSON.stringify({ private: true, scripts: { typecheck: "test ! -e type-error" } }))
  const attempt = (...args: readonly string[]) => run("git", args, root, environment)
  const git = (...args: readonly string[]) => {
    const result = attempt(...args)
    if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stdout}${result.stderr}`)
    return result.stdout.trim()
  }
  git("init", "--template=", "--initial-branch=main", "-q")
  git("config", "user.name", "hook-fixture")
  git("config", "user.email", "hook-fixture@example.invalid")
  git("config", "commit.gpgsign", "false")
  git("commit", "--allow-empty", "-qm", "history before the hooks")
  const installed = run(join(root, "node_modules/.bin/lefthook"), ["install"], root, environment)
  expect(installed.status, installed.stdout + installed.stderr).toBe(0)
  return { root, attempt, git }
}

const inCheckout = (use: (fixture: ReturnType<typeof checkout>, folder: string) => void) =>
  Effect.scoped(Effect.map(tempFolder, (folder) => { use(checkout(folder), folder) }))

it.live.each([
  { message: "feat(web): keep the zoom", accepted: true },
  { message: "chore: start work on #30", accepted: true },
  { message: "keep the zoom", accepted: false },
  { message: "feature(web): keep the zoom", accepted: false },
  { message: "feat(unlisted): keep the zoom", accepted: false },
])("checks the message $message before the commit exists", ({ message, accepted }) => inCheckout(({ attempt, git }) => {
  const before = git("rev-parse", "HEAD")
  const result = attempt("commit", "--allow-empty", "-m", message)
  expect(result.status === 0, result.stdout + result.stderr).toBe(accepted)
  expect(git("rev-parse", "HEAD") === before).toBe(!accepted)
}))

it.live("lets Git name its own merge commit", () => inCheckout(({ git }) => {
  git("switch", "-qc", "topic")
  git("commit", "--allow-empty", "-qm", "fix: keep the zoom")
  git("switch", "-q", "main")
  git("commit", "--allow-empty", "-qm", "docs: describe the zoom")
  git("merge", "--no-edit", "topic")
  expect(git("log", "-1", "--format=%s")).toBe("Merge branch 'topic'")
}))

it.live("lints the staged files only, without the excluded folders", () => inCheckout(({ root, attempt, git }) => {
  const scripts = join(root, ".github/scripts")
  const fixtures = join(root, "scripts/quality/fixtures")
  for (const folder of [scripts, fixtures]) mkdirSync(folder, { recursive: true })
  writeFileSync(join(scripts, "cast.ts"), "export const zoom = JSON.parse(\"1\") as number\n")
  writeFileSync(join(scripts, "zoom.ts"), "export const zoom = 1\n")
  writeFileSync(join(fixtures, "cast.ts"), "export const zoom = JSON.parse(\"1\") as number\n")
  git("add", ".github/scripts/zoom.ts", "scripts/quality/fixtures/cast.ts")
  git("commit", "-qm", "fix: keep the zoom")
  git("add", ".github/scripts/cast.ts")
  const result = attempt("commit", "-m", "fix: read the zoom")
  expect(result.status).not.toBe(0)
  expect(result.stdout + result.stderr).toContain("consistent-type-assertions")
  expect(git("log", "-1", "--format=%s")).toBe("fix: keep the zoom")
}))

it.live("pushes nothing until the type check passes", () => inCheckout(({ root, attempt, git }, folder) => {
  const remote = join(folder, "remote.git")
  git("init", "--bare", "-q", remote)
  git("remote", "add", "origin", remote)
  git("add", "package.json")
  git("commit", "-qm", "chore: add the manifest")
  writeFileSync(join(root, "type-error"), "")
  expect(attempt("push", "origin", "main").status).not.toBe(0)
  expect(existsSync(join(remote, "refs/heads/main"))).toBe(false)
  rmSync(join(root, "type-error"))
  git("push", "-q", "origin", "main")
  expect(git("ls-remote", "origin", "refs/heads/main")).toContain(git("rev-parse", "HEAD"))
}))
