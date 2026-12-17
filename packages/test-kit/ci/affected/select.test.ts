import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { run, select, withFixtureEffect } from "./fixture.ts"

const contract = "@easter-review-desk-mcp/contract"
const markEngine = "@easter-review-desk-mcp/mark-engine"
const testKit = "@easter-review-desk-mcp/test-kit"
const web = "@easter-review-desk-mcp/web"
const server = "@easter-review-desk-mcp/server"
const mcp = "@easter-review-desk-mcp/mcp"
const extension = "@easter-review-desk-mcp/extension"

const packages = [contract, markEngine, testKit, web, server, mcp, extension]

function tasks(...entries: readonly string[]): string[] {
  return entries.toSorted((left, right) => left.localeCompare(right))
}

const mcpTasks = tasks(
  `${web}#build`,
  `${markEngine}#build`,
  `${contract}#build`,
  `${contract}#lint`,
  `${contract}#typecheck`,
  `${mcp}#build`,
  `${mcp}#lint`,
  `${mcp}#test`,
  `${mcp}#typecheck`,
  `${testKit}#build`,
  `${testKit}#lint`,
  `${testKit}#typecheck`,
)

const contractTasks = tasks(
  `${contract}#build`,
  `${contract}#lint`,
  `${contract}#test`,
  `${contract}#typecheck`,
  `${extension}#build`,
  `${extension}#lint`,
  `${extension}#test`,
  `${extension}#typecheck`,
  `${markEngine}#build`,
  `${markEngine}#lint`,
  `${markEngine}#test`,
  `${markEngine}#typecheck`,
  `${mcp}#build`,
  `${mcp}#lint`,
  `${mcp}#test`,
  `${mcp}#typecheck`,
  `${server}#build`,
  `${server}#lint`,
  `${server}#test`,
  `${server}#typecheck`,
  `${testKit}#build`,
  `${testKit}#lint`,
  `${testKit}#test`,
  `${testKit}#typecheck`,
  `${web}#build`,
  `${web}#lint`,
  `${web}#test`,
  `${web}#typecheck`,
)

const testKitTasks = tasks(
  `${contract}#build`,
  `${contract}#lint`,
  `${contract}#typecheck`,
  `${markEngine}#build`,
  `${markEngine}#lint`,
  `${markEngine}#typecheck`,
  `${mcp}#build`,
  `${mcp}#lint`,
  `${mcp}#test`,
  `${mcp}#typecheck`,
  `${server}#build`,
  `${server}#lint`,
  `${server}#test`,
  `${server}#typecheck`,
  `${testKit}#build`,
  `${testKit}#lint`,
  `${testKit}#test`,
  `${testKit}#typecheck`,
  `${web}#build`,
  `${web}#lint`,
  `${web}#typecheck`,
)

const sampleInputTasks = tasks(
  `${contract}#build`,
  `${markEngine}#build`,
  `${server}#test`,
  `${testKit}#build`,
  `${web}#build`,
)

const allTasks = tasks(...packages.flatMap((name) => [`${name}#build`, `${name}#lint`, `${name}#test`, `${name}#typecheck`]))

const toolchainTasks = tasks(
  ...packages.flatMap((name) => [`${name}#lint`, `${name}#typecheck`]),
)

it.effect("selects only the mcp tasks and their prerequisites for an mcp change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("apps/mcp/src/index.ts", "changed\n")
    const head = fixture.commit("mcp change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(mcpTasks)
    expect(result.checks).toEqual([])
    expect(result.tasks.filter((task) => task.startsWith(`${web}#`) || task.startsWith(`${extension}#`))).toEqual([`${web}#build`])
  }), 20_000)

it.effect("selects the contract tasks and its declared consumers for a contract change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/contract/src/index.ts", "changed\n")
    const head = fixture.commit("contract change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(contractTasks)
    expect(result.checks).toEqual([])
    for (const consumer of [web, server, mcp, extension]) {
      expect(result.tasks).toContain(`${consumer}#build`)
      expect(result.tasks).toContain(`${consumer}#test`)
    }
  }), 20_000)

it.effect("selects the consumer tests of the packages that depend on a test-kit change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/test-kit/src/index.ts", "changed\n")
    const head = fixture.commit("test-kit change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(testKitTasks)
    expect(result.checks).toEqual([])
    expect(result.tasks).toContain(`${server}#test`)
    expect(result.tasks).toContain(`${mcp}#test`)
  }), 20_000)

it.effect("selects the test that reads a changed test input", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("docs/prototype/src/assets/samples/skeleton-load.mp4", "changed\n")
    const head = fixture.commit("test input change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(sampleInputTasks)
    expect(result.tasks).toContain(`${server}#test`)
    expect(result.checks).toEqual(["prototype"])
  }), 20_000)

it.effect("selects the test that reads the changed release config and installs the dependencies", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.write("release-please-config.json", "{}\n")
    const head = fixture.commit("release config change")

    const result = select(fixture.root, [base, head])
    const plan = select(fixture.root, ["--plan", base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toContain(`${testKit}#test`)
    expect(result.checks).toEqual([])
    expect(plan.status, plan.stderr).toBe(0)
    expect(plan.install).toBe("true")
    expect(plan.checks).toEqual([])
  }), 20_000)

it.effect("needs no dependency install for a root file that no task reads", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.write("docs/plan/page.md", "changed\n")
    const head = fixture.commit("unread root file change")

    const plan = select(fixture.root, ["--plan", base, head])

    expect(plan.status, plan.stderr).toBe(0)
    expect(plan.install).toBe("false")
    expect(plan.checks).toEqual([])
  }), 20_000)

it.effect("selects the package gates that read a changed global toolchain file", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("tsconfig.base.json", "\n")
    const head = fixture.commit("toolchain change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(toolchainTasks)
    expect(result.checks).toEqual(["quality"])
  }), 20_000)

it.effect("selects the root check and no package task for a ci workflow change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("_github/workflows/ci.yml", "# changed\n")
    const head = fixture.commit("ci workflow change")

    const result = select(fixture.root, [base, head])
    const plan = select(fixture.root, ["--plan", base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([])
    expect(result.checks).toEqual(["ci-affected"])
    expect(plan.install).toBe("true")
    expect(plan.checks).toEqual(["ci-affected"])
  }), 20_000)

it.effect("selects nothing for an evidence-only change and needs no dependency install", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("docs/evidence/issue-1/shot.png", "changed\n")
    const head = fixture.commit("evidence change")

    const result = select(fixture.root, [base, head])
    const plan = select(fixture.root, ["--plan", base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([])
    expect(result.checks).toEqual([])
    expect(plan.install).toBe("false")
    expect(plan.checks).toEqual([])
  }), 20_000)

it.effect("selects the root checks and no package task for a root script change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("scripts/browser/index.ts", "changed\n")
    const head = fixture.commit("root script change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([])
    expect(result.checks).toEqual(["root-typecheck", "root-lint"])
  }), 20_000)

it.effect("selects the quality probe for a quality script change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("scripts/quality/run.ts", "changed\n")
    const head = fixture.commit("quality script change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([])
    expect(result.checks).toEqual(["root-typecheck", "root-lint", "quality"])
  }), 20_000)

it.effect("selects the quality check and no package task for a root manifest change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("package.json", "\n")
    const head = fixture.commit("root manifest change")

    const result = select(fixture.root, [base, head])
    const plan = select(fixture.root, ["--plan", base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([])
    expect(result.checks).toEqual(["quality"])
    expect(plan.install).toBe("true")
    expect(plan.checks).toEqual(["quality"])
  }), 20_000)

it.effect("selects the selection test and every package task for a task graph change", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("turbo.json", "\n")
    const head = fixture.commit("task graph change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(allTasks)
    expect(result.checks).toEqual(["ci-affected"])
  }), 20_000)

it.effect("gives the same task list on a detached head", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/contract/src/index.ts", "changed\n")
    const head = fixture.commit("contract change")
    fixture.git("checkout", "--detach", head)

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(contractTasks)
  }), 20_000)

it.effect("covers the whole change range across several commits", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/contract/src/index.ts", "changed\n")
    fixture.commit("contract change")
    fixture.append("packages/mark-engine/src/index.ts", "changed\n")
    const head = fixture.commit("mark-engine change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(contractTasks)
    expect(result.tasks).toContain(`${mcp}#test`)
    expect(result.tasks).toContain(`${markEngine}#test`)
  }), 20_000)

it.effect("stops before selecting on a shallow history", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/contract/src/index.ts", "changed\n")
    fixture.commit("contract change")

    const parent = mkdtempSync(join(tmpdir(), "affected-shallow-"))
    const clone = join(parent, "clone")
    try {
      const cloned = run("git", ["clone", "--depth", "1", `file://${fixture.root}`, clone], parent)
      expect(cloned.status, cloned.stderr).toBe(0)

      const result = select(clone, [base, cloneHead(clone)])

      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain("shallow")
      expect(result.tasks).toEqual([])
    } finally {
      rmSync(parent, { recursive: true, force: true })
    }
  }), 20_000)

it.effect("stops before selecting when the base commit is missing", () =>
  withFixtureEffect((fixture) => {
    const head = fixture.head

    const result = select(fixture.root, ["0".repeat(40), head])

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain("not present")
    expect(result.tasks).toEqual([])
  }), 20_000)

function cloneHead(root: string): string {
  const result = run("git", ["rev-parse", "HEAD"], root)
  return result.stdout.trim()
}
