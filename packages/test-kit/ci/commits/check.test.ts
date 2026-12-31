import { commitlintRecording } from "./commitlint-recording.ts"
import { execFileSync } from "node:child_process"
import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { Effect } from "effect"
import { beforeAll, expect, it } from "@effect/vitest"
import { run, scripts, withProcessFixture } from "./process-fixture.ts"

function repository(root: string) {
  function git(...args: readonly string[]): string {
    const result = run("git", [
      "-c", "user.name=commit-fixture",
      "-c", "user.email=commit-fixture@example.invalid",
      "-c", "commit.gpgsign=false",
      "-c", "core.hooksPath=/dev/null",
      ...args,
    ], root, { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" })
    if (result.status !== 0) {
      throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`)
    }
    return result.stdout.trim()
  }
  function commit(message: string): string {
    git("commit", "--allow-empty", "--allow-empty-message", "-qm", message)
    return git("rev-parse", "HEAD")
  }
  git("init", "--template=", "--object-format=sha1", "-q")
  return { git, commit, base: commit("history outside the pull request") }
}

const invalid = [
  { name: "an invalid subject", message: "forgot the commit type" },
  { name: "a tag-like subject", message: "v1.2.3" },
  { name: "an empty message", message: "" },
]

// Share immutable Git objects across all read-only ranges. Each invocation has its own lint stub.
function offlineHistory(folder: string) {
  const root = join(folder, "origin")
  mkdirSync(root)
  const clone = join(folder, "clone")
  const git = (args: string[], input?: string) => execFileSync("git", args, {
    cwd: root, encoding: "utf8", input, env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" },
  })
  git(["init", "--bare", "--template=", "--object-format=sha1", "--initial-branch=main", "-q"])
  const data = (text: string) => `data ${String(Buffer.byteLength(text))}\n${text}\n`
  const messages = [
    "history outside the pull request",
    ...invalid.flatMap(({ message }) => [message, "fix: follow up"]),
  ]
  const input = messages.map((text, index) => {
    const mark = `:${String(index + 1)}`
    return `commit refs/heads/main\nmark ${mark}\ncommitter Fixture <fixture@example.invalid> 1 +0000\n` +
      data(text) + `\nget-mark ${mark}\n`
  }).join("")
  const revisions = git(["fast-import", "--quiet"], input).trim().split("\n")
  const copy = run("git", ["clone", "--template=", "--no-checkout", "--no-local", root, clone], folder)
  expect(copy.status, copy.stderr).toBe(0)
  renameSync(root, join(folder, "offline"))
  function revision(index: number) {
    const sha = revisions[index]
    if (!sha) throw new Error("Missing Git fixture revision")
    return sha
  }
  return { clone, revision }
}

let history: ReturnType<typeof offlineHistory>
beforeAll(() => Effect.gen(function* () {
  history = offlineHistory(yield* tempFolder)
}))

function check(root: string, base: string, head: string, tools = root) {
  const cli = join(tools, "commitlint")
  writeFileSync(cli, `#!${process.execPath}
const input = require("node:fs").readFileSync(0, "utf8").replace(/\\n+$/, "")
const status = new Map(${JSON.stringify([...commitlintRecording])}).get(input)
if (status === undefined || JSON.stringify(process.argv.slice(2)) !== ${JSON.stringify(JSON.stringify([
    "--config", join(scripts, "../../../commitlint.config.mjs"), "--no-color", "--strict",
  ]))}) throw new Error("Unrecorded commitlint call " + JSON.stringify(input))
process.exitCode = status
`, { mode: 0o755 })
  const result = run(process.execPath, [join(scripts, "check.mts"), base, head], root, { ...process.env, COMMITLINT_BIN: cli })
  expect(result.stderr).not.toContain("Unrecorded commitlint call")
  return result
}

it.effect("accepts squash messages", () => withProcessFixture((root) => {
  const { commit, base } = repository(root)
  commit("fix(ci): preserve the user's resolution (#427)\n\nPull request #17")
  const head = commit("feat(web): add review")
  const result = check(root, base, head)
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain(`commitlint checked 2 commits in ${base}..${head}`)
}))

it.effect("accepts feat, fix, breaking and multiline commits and skips merge commits", () =>
  withProcessFixture((root) => {
    const { git, commit, base } = repository(root)
    commit("feat(web): add review")
    const fix = commit("fix: retain the decision")
    commit("feat!: change the review format\n\nBREAKING CHANGE: clients must send a review ID")
    const head = commit("docs: explain review intake\n\nDescribe how to submit a review.\nInclude the supported media types.")
    const merge = git("commit-tree", `${head}^{tree}`, "-p", head, "-p", fix, "-m", "Merge a pull request")

    const result = check(root, base, merge)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`commitlint checked 4 commits in ${base}..${merge}`)
  }))

it.effect.each(invalid.map((entry, index) => ({ ...entry, position: 1 + index * 2 })))(
  "rejects $name before the tip and identifies its SHA", ({ message, position }) =>
    withProcessFixture((tools) => {
      const { clone, revision } = history
      const head = revision(position + 1)
      const result = check(clone, revision(position - 1), head, tools)
      expect(result.status).not.toBe(0)
      expect(result.status).toBe(commitlintRecording.get(message))
      expect(result.stderr).toContain(`commitlint failed for commit ${revision(position)}`)
      expect(result.stderr).not.toContain(head)
    }),
)

it.effect("accepts an empty range and rejects a missing base commit", () =>
  withProcessFixture((root) => {
    const { base } = repository(root)
    const empty = check(root, base, base)
    expect(empty.status, empty.stderr).toBe(0)
    expect(empty.stdout).toContain("commitlint checked 0 commits")

    const missing = check(root, "0".repeat(40), base)
    expect(missing.status).not.toBe(0)
    expect(missing.stderr).toContain(`the base commit ${"0".repeat(40)} is not present`)
  }))

// Put together here, because this check would reject the test file that contains them.
const person = "jdoe"
const homeFolders = [["", "Users", person].join("/"), ["", "home", person].join("/"), ["C:", "Users", person].join("\\"),
  ["C:", "Users", person].join("\\\\"), ["c:", "users", person].join("\\"), ["", "Users", person].join("\\/"), ["", "home", person].join("\\/"),
  ["", "Users", person, "app"].join("-"), ["", "home", person, "app"].join("-"),
  ["c:", "users", person].join("/"), encodeURIComponent(["", "home", person].join("/")),
  ["..", "..", "home", person].join("/"), ["", "mnt", "c", "Users", person].join("-")]
const rewrite = "Rewrite the history of the branch and force-push it."

function committer(root: string) {
  const { git, commit, base } = repository(root)
  function write(text: string | Buffer, message = "feat(web): add review"): string {
    writeFileSync(join(root, "notes.txt"), text)
    git("add", "notes.txt")
    return commit(message)
  }
  return { git, commit, base, write }
}

function expectRejected(result: ReturnType<typeof check>, ...places: readonly string[]): void {
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(`in the history of this pull request:\n${places.join("\n")}\n${rewrite}`)
  expect(result.stdout + result.stderr).not.toContain(person)
}

it.effect.each(homeFolders.map((folder) => ({ folder })))("rejects a commit that adds a home folder", ({ folder }) =>
  withProcessFixture((root) => {
    const { base, write } = committer(root)
    const head = write(`first\nsee ${folder}/project\n`)
    expectRejected(check(root, base, head), `${head}: notes.txt`)
  }))

it.effect("rejects a home folder that a later commit deletes, and accepts the rewritten history", () =>
  withProcessFixture((root) => {
    const { git, base, write } = committer(root)
    const added = write(`${String(homeFolders[0])}/project\n`)
    const deleted = write("clean\n", "fix: retain the decision")
    expectRejected(check(root, base, deleted), `${added}: notes.txt`)

    git("reset", "-q", "--soft", base)
    const rewritten = git("commit", "-qm", "feat(web): add review") + git("rev-parse", "HEAD")
    const result = check(root, base, rewritten)
    expect(result.status, result.stderr).toBe(0)
  }))

it.effect("rejects a file name that holds a home folder, also of an empty and a renamed file, and never prints it", () =>
  withProcessFixture((root) => {
    const { git, commit, base } = committer(root)
    const folder = join(root, "Users", person)
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, "empty.txt"), "")
    git("add", "Users")
    const added = commit("feat(web): add review")
    git("mv", `Users/${person}`, "copy")
    commit("fix: retain the decision")
    mkdirSync(join(root, "Users"), { recursive: true })
    git("mv", "copy", `Users/${person}`)
    const renamed = commit("fix: retain the decision")
    writeFileSync(join(folder, "notes.txt"), `${String(homeFolders[0])}/project\n`)
    git("add", "Users")
    const head = commit("fix: retain the decision")
    expectRejected(check(root, base, head), `${added}: a file name`, `${renamed}: a file name`, `${head}: a file name`)
  }))

it.effect.each([{ attribute: "-diff" }, { attribute: "binary" }])("finds a home folder although .gitattributes says $attribute", ({ attribute }) =>
  withProcessFixture((root) => {
    const { git, base, write } = committer(root)
    writeFileSync(join(root, ".gitattributes"), `* ${attribute}\n`)
    git("add", ".gitattributes")
    const head = write(`${String(homeFolders[0])}/project\n`)
    expectRejected(check(root, base, head), `${head}: notes.txt`)
  }))

it.effect("rejects a home folder in a commit message", () => withProcessFixture((root) => {
  const { base, commit } = committer(root)
  const head = commit(`fix: retain the decision\n\nFound in ${String(homeFolders[1])}/project`)
  expectRejected(check(root, base, head), `${head}: the commit message`)
}))

it.effect("rejects a home folder that only a merge commit adds, and not one that the base already has", () =>
  withProcessFixture((root) => {
    const { git, write, commit } = committer(root)
    const base = write(`${String(homeFolders[0])}/old\n`)
    const side = commit("feat(web): add review")
    git("checkout", "-q", "--detach", base)
    const other = commit("fix: retain the decision")
    const merge = (tree: string) => git("commit-tree", tree, "-p", other, "-p", side, "-m", "Merge a pull request")

    const clean = check(root, base, merge(`${other}^{tree}`))
    expect(clean.status, clean.stderr).toBe(0)

    writeFileSync(join(root, "merged.txt"), `${String(homeFolders[1])}/project\n`)
    git("add", "merged.txt")
    const dirty = merge(git("write-tree"))
    expectRejected(check(root, base, dirty), `${dirty}: merged.txt`)
  }))

it.effect("accepts a home folder that the base already has in the lines of a resolved merge conflict", () =>
  withProcessFixture((root) => {
    const { git, write } = committer(root)
    const known = `${String(homeFolders[0])}/old\n`
    const base = write(`${known}base\n`)
    const side = write("side\n")
    git("checkout", "-q", "--detach", base)
    const other = write(`${known}other\n`, "fix: retain the decision")
    write(`${known}resolved\n`)
    const merge = git("commit-tree", "HEAD^{tree}", "-p", side, "-p", other, "-m", "Merge a pull request")
    const result = check(root, base, merge)
    expect(result.status, result.stderr).toBe(0)
  }))

it.effect("rejects a renamed file that holds a home folder", () => withProcessFixture((root) => {
  const { git, commit, write } = committer(root)
  const base = write(`${String(homeFolders[0])}/project\n`)
  git("mv", "notes.txt", "renamed.txt")
  const head = commit("fix: retain the decision")
  expectRejected(check(root, base, head), `${head}: renamed.txt`)
}))

it.effect("accepts placeholders, addresses, deleted lines and binary files", () => withProcessFixture((root) => {
  const { write } = committer(root)
  const base = write(`${String(homeFolders[0])}/old\n`)
  write("/Users/<name>/project, /home/$USER, C:\\Users\\<name>, /home/.config, /users/17, /home/runner/work\n" +
    "-Users-<name>-app, -home-runner-work, stay-at-home-office, nav-home-icon, nav--home-icon, --home-icon, &-home-icon\n" +
    "https://example.com/home/page, https://example.com/Users/17, https:\\/\\/example.com\\/Users\\/17\n" +
    "../../home/<name>, c:/users/$USER, %2Fhome%2Frunner%2Fwork, https%3A%2F%2Fexample.com%2Fhome%2Fpage, -mnt-c-Users-<name>\n")
  const head = write(Buffer.concat([Buffer.from([0, 255, 254]), Buffer.from(`${String(homeFolders[0])}/binary\n`)]))
  const result = check(root, base, head)
  expect(result.status, result.stderr).toBe(0)
}))
