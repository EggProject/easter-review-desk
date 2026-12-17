import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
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
  git("init", "--object-format=sha1", "-q")
  return { git, commit, base: commit("history outside the pull request") }
}

function check(root: string, base: string, head: string) {
  return run("node", [join(scripts, "check.mts"), base, head], root)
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
  }), 30_000)

it.effect.each([
  { name: "an invalid subject", message: "forgot the commit type" },
  { name: "a tag-like subject", message: "v1.2.3" },
  { name: "an empty message", message: "" },
])("rejects $name before the tip and identifies its SHA", ({ message }) =>
  withProcessFixture((root) => {
    const { commit, base } = repository(root)
    const bad = commit(message)
    const head = commit("fix: follow up")

    const result = check(root, base, head)
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(`commitlint failed for commit ${bad}`)
    expect(result.stderr).not.toContain(head)
  }), 30_000)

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
  withProcessFixture((root) => {
    const origin = join(root, "origin")
    mkdirSync(origin)
    const { git, commit } = repository(origin)
    writeFileSync(join(origin, "old.txt"), "the removed file\n")
    git("add", "old.txt")
    const start = commit("test: add the file to remove")
    rmSync(join(origin, "old.txt"))
    writeFileSync(join(origin, "new.txt"), "a different new file\n")
    git("add", "-A")
    const head = commit("refactor: replace the removed file")
    git("config", "uploadpack.allowFilter", "true")

    const clone = join(root, "clone")
    const cloned = run("git", ["clone", "-q", "--no-local", "--filter=blob:none", origin, clone], root)
    expect(cloned.status, cloned.stderr).toBe(0)
    // The CI checkout cannot fetch a missing object later, so the clone's remote must be unreachable here too.
    expect(run("git", ["remote", "set-url", "origin", join(root, "missing")], clone).status).toBe(0)

    const result = check(clone, start, head)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`commitlint checked 1 commits in ${start}..${head}`)
  }), 30_000)
