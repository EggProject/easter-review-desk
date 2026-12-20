import { commitlintRecording } from "./commitlint-recording.ts"
import { execFileSync } from "node:child_process"
import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tempFolder } from "../../src/effect/temp-folder.ts"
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
    "history outside the pull request", "test: add the file to remove", "refactor: replace the removed file",
    ...invalid.flatMap(({ message }) => [message, "fix: follow up"]),
  ]
  const input = messages.map((text, index) => {
    const mark = `:${String(index + 1)}`
    const change = index === 1 ? "M 100644 inline old.txt\n" + data("the removed file\n")
      : index === 2 ? "D old.txt\nM 100644 inline new.txt\n" + data("a different new file\n") : ""
    return `commit refs/heads/main\nmark ${mark}\ncommitter Fixture <fixture@example.invalid> 1 +0000\n` +
      data(text) + change + `\nget-mark ${mark}\n`
  }).join("")
  const revisions = git(["fast-import", "--quiet"], input).trim().split("\n")
  git(["config", "uploadpack.allowFilter", "true"])
  const copy = run("git", ["clone", "--template=", "--no-checkout", "--no-local", "--filter=blob:none", root, clone], folder)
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

it.effect("accepts ordinary and version PR squash messages", () => withProcessFixture((root) => {
  const { commit, base } = repository(root)
  commit("fix(ci): preserve the user's resolution (#427)\n\nPull request #17")
  const head = commit("chore(main): release 1.2.3\n\nPull request #17")
  const result = check(root, base, head)
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain(`commitlint checked 2 commits in ${base}..${head}`)
}))

it.effect("accepts feat, fix, breaking and multiline commits and skips merge commits", () =>
  withProcessFixture((root) => {
    const { git, commit, base } = repository(root)
    commit("feat(review): add review")
    const fix = commit("fix: retain the decision")
    commit("feat!: change the review format\n\nBREAKING CHANGE: clients must send a review ID")
    const head = commit("docs: explain review intake\n\nDescribe how to submit a review.\nInclude the supported media types.")
    const merge = git("commit-tree", `${head}^{tree}`, "-p", head, "-p", fix, "-m", "Merge a pull request")

    const result = check(root, base, merge)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`commitlint checked 4 commits in ${base}..${merge}`)
  }))

it.effect.each(invalid.map((entry, index) => ({ ...entry, position: 3 + index * 2 })))(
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

it.effect("reads the messages of a blobless clone without fetching the blob of a deleted file", () =>
  withProcessFixture((tools) => {
    const { clone, revision } = history
    const middle = revision(1)
    const head = revision(2)
    const absent = () => {
      const missing = run("git", ["rev-list", "--objects", "--missing=print", head], clone)
      expect(missing.status, missing.stderr).toBe(0)
      return missing.stdout.split("\n").filter(line => line.startsWith("?")).sort()
    }
    const before = absent()
    expect(before).toHaveLength(2)
    const result = check(clone, middle, head, tools)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`commitlint checked 1 commits in ${middle}..${head}`)
    expect(absent()).toEqual(before)
  }))
