import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { workspaceRoot } from "@easter-review-desk/planner-tests/planner-tests"
import { run } from "./process-fixture.ts"

const environment = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }

// A checkout with the real hook settings and tools. Its own typecheck script stands in for the workspace check.
function checkout(folder: string) {
  const root = join(folder, "work")
  mkdirSync(join(root, "packages/test-kit"), { recursive: true })
  for (const path of ["lefthook.yml", "commitlint.config.mjs", "eslint.config.mjs", ".agents/config/commit-scopes.json",
    ".github/scripts/commits/home-folder.mts"]) {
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

// Put together here, because the check would reject the test file that contains it.
const person = "jdoe"
const folderOfPerson = ["", "home", person].join("/")

// The hook rejects the commit, names the place and never the path.
function expectStopped(result: ReturnType<typeof run>, ...places: readonly string[]): void {
  const output = result.stdout + result.stderr
  expect(result.status, output).not.toBe(0)
  for (const place of places) expect(output).toContain(`home folder in ${place}`)
  expect(output).not.toContain(person)
}

it.live.each([
  { kind: "the content of a staged file", file: "notes.txt", content: folderOfPerson, message: "fix: keep the zoom",
    place: "the staged file notes.txt" },
  { kind: "the name of a staged file", file: `home/${person}/notes.txt`, content: "clean", message: "fix: keep the zoom",
    place: "a staged file name" },
  { kind: "the title of the message", file: "notes.txt", content: "clean", message: `fix: read ${folderOfPerson}`,
    place: "the commit message" },
  { kind: "the body of the message", file: "notes.txt", content: "clean", message: `fix: keep the zoom\n\nIn ${folderOfPerson}`,
    place: "the commit message" },
])("makes no commit with a home folder in $kind", ({ file, content, message, place }) => inCheckout(({ root, attempt, git }) => {
  const before = git("rev-parse", "HEAD")
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), `${content}\n`)
  git("add", "--", file)
  expectStopped(attempt("commit", "-m", message), place)
  expect(git("rev-parse", "HEAD")).toBe(before)
}))

// A branch whose commit the hook never saw, and a commit of its own on main.
function branches(root: string, git: (...args: readonly string[]) => string, file: string, content: string) {
  git("switch", "-qc", "topic")
  writeFileSync(join(root, file), content)
  git("add", file)
  git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "fix: keep the zoom")
  git("switch", "-q", "main")
  writeFileSync(join(root, "notes.txt"), "main\n")
  git("add", "notes.txt")
  git("commit", "-qm", "docs: describe the zoom")
}

it.live("makes no merge commit that brings in a file with a home folder", () => inCheckout(({ root, attempt, git }) => {
  branches(root, git, "topic.txt", `${folderOfPerson}\n`)
  const before = git("rev-parse", "HEAD")
  expectStopped(attempt("merge", "--no-edit", "topic"), "the staged file topic.txt")
  expect(git("rev-parse", "HEAD")).toBe(before)
}))

it.live("makes no merge commit with a home folder in its message", () => inCheckout(({ root, attempt, git }) => {
  branches(root, git, "topic.txt", "clean\n")
  const before = git("rev-parse", "HEAD")
  expectStopped(attempt("merge", "-m", `Merge ${folderOfPerson}`, "topic"), "the commit message")
  expect(git("rev-parse", "HEAD")).toBe(before)
}))

it.live("makes no commit of a resolved merge conflict with a home folder", () => inCheckout(({ root, attempt, git }) => {
  branches(root, git, "notes.txt", "topic\n")
  const before = git("rev-parse", "HEAD")
  expect(attempt("merge", "--no-edit", "topic").status).not.toBe(0)
  writeFileSync(join(root, "notes.txt"), `${folderOfPerson}\n`)
  git("add", "notes.txt")
  expectStopped(attempt("commit", "--no-edit"), "the staged file notes.txt")
  expect(git("rev-parse", "HEAD")).toBe(before)
}))

it.live("commits the removal of a home folder, although the editor shows the removed line", () => inCheckout(({ root, git }) => {
  writeFileSync(join(root, "notes.txt"), `${folderOfPerson}\n`)
  git("add", "notes.txt")
  git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "docs: describe the zoom")
  writeFileSync(join(root, "notes.txt"), "clean\n")
  git("add", "notes.txt")
  // The editor writes the title above the comments and the diff that Git puts into the file.
  const editor = `node -e 'const file = process.argv[1]; const fs = require("node:fs"); fs.writeFileSync(file, "fix: keep the zoom" + fs.readFileSync(file, "utf8"))'`
  const result = run("git", ["commit", "--verbose"], root, { ...environment, GIT_EDITOR: editor })
  expect(result.status, result.stdout + result.stderr).toBe(0)
  expect(git("log", "-1", "--format=%B")).toBe("fix: keep the zoom")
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
