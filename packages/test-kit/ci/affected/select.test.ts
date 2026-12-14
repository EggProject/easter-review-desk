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
  `${extension}#typecheck`,
  `${markEngine}#build`,
  `${markEngine}#lint`,
  `${markEngine}#typecheck`,
  `${mcp}#build`,
  `${mcp}#lint`,
  `${mcp}#typecheck`,
  `${server}#build`,
  `${server}#lint`,
  `${server}#typecheck`,
  `${testKit}#build`,
  `${testKit}#lint`,
  `${testKit}#typecheck`,
  `${web}#build`,
  `${web}#lint`,
  `${web}#typecheck`,
)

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
    expect(result.tasks.some((task) => task.startsWith(`${web}#`) || task.startsWith(`${extension}#`))).toBe(false)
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
    }
  }), 20_000)

it.effect("selects the test that reads a changed test input", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("docs/prototype/src/assets/samples/skeleton-load.mp4", "changed\n")
    const head = fixture.commit("test input change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([`${server}#test`])
    expect(result.checks).toEqual(["prototype"])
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
    fixture.append(".github/workflows/ci.yml", "# changed\n")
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
    fixture.append("apps/mcp/src/index.ts", "changed\n")
    fixture.commit("mcp change")
    fixture.append("packages/contract/src/index.ts", "changed\n")
    const head = fixture.commit("contract change")

    const result = select(fixture.root, [base, head])

    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(tasks(...contractTasks, `${mcp}#test`))
    expect(result.tasks).toContain(`${mcp}#test`)
    expect(result.tasks).toContain(`${contract}#test`)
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
