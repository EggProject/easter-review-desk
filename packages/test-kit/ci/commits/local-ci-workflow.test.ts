import { createHash } from "node:crypto"
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { discoverWorkflow, reviewedWorkflow, selectWorkflow, verifyWorkflow } from "../../../../_github/scripts/commits/local-ci-workflow.ts"
import { run, scripts, withProcessFixture } from "./process-fixture.ts"

const bytes = readFileSync(new URL("../../../../_github/workflows/ci.yml", import.meta.url))
const contents = bytes.toString("utf8")
const hostedPath = ".github/workflows/ci.yml"
const hostedContents = contents.replaceAll("_github/scripts/", ".github/scripts/")
const oid = "a".repeat(40)
const entry = (path: string, mode = "100644 blob") => [mode + " " + oid, path].join("\t") + "\0"

it.effect("matches the sole literal pin and six local script prefixes", () => Effect.sync(() => {
  expect(Buffer.from(contents)).toEqual(bytes)
  expect(createHash("sha256").update(bytes).digest("hex")).toBe("cbba4494382eba884e110e163a1e641687695219276a41c2e9b6bccbacab5278")
  expect(contents.match(/_github\/scripts\//gu)).toHaveLength(6)
  expect(contents).not.toContain(".github/scripts/")
  expect(verifyWorkflow(selectWorkflow(entry(reviewedWorkflow.path)), contents)).toEqual(reviewedWorkflow)
  for (const changed of [hostedContents, "X" + contents.slice(1), contents.slice(0, -1),
    contents.replace("bunx turbo run build", "bunx turbo run lint"),
    contents.replace("steps.select.outputs.tasks != ''", "steps.select.outputs.tasks == ''"),
    contents.replace("retain-on-failure", "off")]) {
    expect(() => verifyWorkflow(reviewedWorkflow, changed)).toThrow("differs")
  }
}))

it.effect("rejects hosted, missing, non-regular and malformed tree results", () => Effect.sync(() => {
  const local = entry(reviewedWorkflow.path)
  const hosted = entry(hostedPath)
  expect(selectWorkflow(entry(reviewedWorkflow.path, "100755 blob"))).toEqual(reviewedWorkflow)
  for (const tree of [hosted, hosted + local, local + hosted]) {
    expect(() => selectWorkflow(tree)).toThrow("forbidden hosted CI workflow")
  }
  expect(() => selectWorkflow(local + local)).toThrow("multiple workflow entries")
  expect(() => selectWorkflow("")).toThrow("candidate is missing _github/workflows/ci.yml")
  for (const mode of ["120000 blob", "040000 tree", "160000 commit"]) {
    expect(() => selectWorkflow(entry(reviewedWorkflow.path, mode))).toThrow("tracked regular file")
  }
  for (const tree of [local.slice(0, -1), entry(reviewedWorkflow.path, "invalid"), entry("_github/workflows/other.yml")]) {
    expect(() => selectWorkflow(tree)).toThrow("malformed")
  }
}))

it.effect("verifies the local-only head and rejects a mixed head in real bare Git history", () => withProcessFixture(async (root) => {
  const history = join(root, "history.git")
  const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  function git(...args: string[]): string {
    const result = run("git", args, root, env)
    expect(result.status, result.stderr).toBe(0)
    return result.stdout
  }
  git("init", "--bare", "--template=", "--object-format=sha1", history)
  function commitWorkflow(path: string, text: string): string {
    mkdirSync(join(root, dirname(path)), { recursive: true })
    writeFileSync(join(root, path), text)
    git("--git-dir=" + history, "--work-tree=" + root, "add", "--", path)
    const tree = git("--git-dir=" + history, "write-tree").trim()
    return git("--git-dir=" + history, "-c", "user.name=CI fixture", "-c", "user.email=ci@example.invalid",
      "commit-tree", tree, "-m", "Workflow layout fixture").trim()
  }
  const head = commitWorkflow(reviewedWorkflow.path, contents)
  const mixed = commitWorkflow(hostedPath, hostedContents)
  writeFileSync(join(root, reviewedWorkflow.path), "working tree decoy")
  const discover = (revision: string) =>
    discoverWorkflow((_step, ...args) => Promise.resolve(git("--git-dir=" + history, ...args)), revision)
  const selected = await discover(head)
  const blob = git("--git-dir=" + history, "show", head + ":" + selected.path)
  const verified = verifyWorkflow(selected, blob)
  expect(verified).toEqual(reviewedWorkflow)
  await expect(discover(mixed)).rejects.toThrow("forbidden hosted CI workflow")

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
