import { createHash } from "node:crypto"
import { cpSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { discoverWorkflow, reviewedWorkflows, selectWorkflow, verifyWorkflow } from "../../../../.github/scripts/commits/local-ci-workflow.ts"
import { run, scripts, withProcessFixture } from "./process-fixture.ts"

const [current, future] = reviewedWorkflows
const bytes = readFileSync(new URL("../../../../.github/workflows/ci.yml", import.meta.url))
const contents = bytes.toString("utf8")
const proposed = contents.replace(/\.github\/scripts\//gu, "_github/scripts/")
const oid = "a".repeat(40)
const entry = (path: string, mode = "100644 blob") => [mode + " " + oid, path].join("\t") + "\0"

it.effect("matches the current and proposed literal pins with six prefix substitutions", () => Effect.sync(() => {
  expect(Buffer.from(contents)).toEqual(bytes)
  expect(createHash("sha256").update(bytes).digest("hex")).toBe("3b80e2af9e4fd3b50aced1afc5a470d21a229624d47846afe6707a9a78a369b4")
  expect(contents.match(/\.github\/scripts\//gu)).toHaveLength(6)
  expect(proposed).not.toContain(".github/scripts/")
  expect(createHash("sha256").update(proposed).digest("hex")).toBe("cbba4494382eba884e110e163a1e641687695219276a41c2e9b6bccbacab5278")
  for (const [workflow, own, crossed] of [[current, contents, proposed], [future, proposed, contents]] as const) {
    expect(verifyWorkflow(selectWorkflow(entry(workflow.path)), own)).toEqual(workflow)
    for (const changed of [crossed, "X" + own.slice(1), own.slice(0, -1),
      own.replace("bunx turbo run build", "bunx turbo run lint"),
      own.replace("steps.select.outputs.tasks != ''", "steps.select.outputs.tasks == ''"),
      own.replace("retain-on-failure", "off")]) {
      expect(() => verifyWorkflow(workflow, changed)).toThrow("differs")
    }
  }
}))

it.effect("rejects ambiguous, missing, non-regular and malformed tree results", () => Effect.sync(() => {
  expect(selectWorkflow(entry(future.path, "100755 blob"))).toEqual(future)
  expect(() => selectWorkflow(entry(current.path) + entry(future.path))).toThrow("multiple workflow entries")
  expect(() => selectWorkflow("")).toThrow("neither reviewed workflow path")
  for (const mode of ["120000 blob", "040000 tree", "160000 commit"]) {
    expect(() => selectWorkflow(entry(future.path, mode))).toThrow("tracked regular file")
  }
  for (const tree of [entry(future.path).slice(0, -1), entry(future.path, "invalid"), entry("_github/workflows/other.yml")]) {
    expect(() => selectWorkflow(tree)).toThrow("malformed")
  }
}))

it.effect("discovers and verifies the renamed layout from a real bare Git repository", () => withProcessFixture(async (root) => {
  const history = join(root, "history.git")
  const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  function git(...args: string[]): string {
    const result = run("git", args, root, env)
    expect(result.status, result.stderr).toBe(0)
    return result.stdout
  }
  git("init", "--bare", "--template=", "--object-format=sha1", history)
  mkdirSync(join(root, future.root, "workflows"), { recursive: true })
  writeFileSync(join(root, future.path), proposed)
  git("--git-dir=" + history, "--work-tree=" + root, "add", "--", future.path)
  const tree = git("--git-dir=" + history, "write-tree").trim()
  const head = git("--git-dir=" + history, "-c", "user.name=CI fixture", "-c", "user.email=ci@example.invalid",
    "commit-tree", tree, "-m", "Renamed workflow fixture").trim()
  renameSync(join(root, future.root), join(root, current.root))
  writeFileSync(join(root, current.path), contents)
  const selected = await discoverWorkflow((_step, ...args) => Promise.resolve(git("--git-dir=" + history, ...args)), head)
  const blob = git("--git-dir=" + history, "show", head + ":" + selected.path)
  expect(selected).toEqual(future)
  const verified = verifyWorkflow(selected, blob)
  expect(verified).toEqual(future)

  const affected = join(verified.scripts, "affected")
  cpSync(join(scripts, "../affected"), join(root, affected), { recursive: true })
  writeFileSync(join(root, "package.json"), '{"workspaces":[]}')
  writeFileSync(join(root, "turbo.json"), '{"tasks":{}}')
  const plan = run("bun", ["run", affected + "/select.ts", "--plan", head, head], root, {
    ...env, GIT_DIR: history, GIT_WORK_TREE: root,
  })
  expect(plan.status, plan.stderr).toBe(0)
  expect(plan.stdout).toBe("install false\n")
}))
