import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterEach, vi } from "vitest"
import * as importedConfig from "../../../../_github/scripts/affected/turbo-inputs.ts"
import { main } from "../../../../_github/scripts/affected/select.ts"
import { affectedTasks } from "../../../../_github/scripts/affected/turbo-tasks.ts"
import { affected } from "../browser/mock-tasks.ts"
import { workspaceRoot } from "./fixture.ts"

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

const config = readFileSync(join(workspaceRoot, "turbo.json"), "utf8")
const kit = `${testKit}#test`
const build = `${contract}#build`
const base = "a".repeat(40)
const head = "b".repeat(40)
const spawn = vi.hoisted(() => vi.fn())
vi.mock("node:child_process", () => ({ spawnSync: spawn }))
afterEach(() => vi.restoreAllMocks())

function node(taskId: string, dependencies: string[] = [], inputs: Record<string, string> = {}) {
  return { taskId, dependencies, inputs, command: "run", directory: "pkg", resolvedTaskDefinition: { cache: true, inputs: [] } }
}

interface Scenario {
  paths: string[]
  before?: unknown[]
  after?: unknown[]
  previousConfig?: string
  shallow?: boolean
  missing?: string
}

function setup({ paths, before, after = [], previousConfig = config, shallow, missing }: Scenario) {
  vi.spyOn(process, "cwd").mockReturnValue(workspaceRoot)
  const result = (stdout: string, status = 0) => ({ stdout, status, stderr: "" })
  spawn.mockImplementation((cmd: string, args: string[], options: { cwd: string, env: NodeJS.ProcessEnv }) => {
    if (cmd === "git") {
      switch (args[0]) {
        case "rev-parse":
          if (args.includes("--is-shallow-repository")) return result(String(shallow ?? false))
          return result("commit", missing && args.includes(`${missing}^{commit}`) ? 1 : 0)
        case "diff":
          expect(args).toContain(`${base}...${head}`)
          return result(paths.join("\0"))
        case "clone": return result("")
        case "checkout":
          expect(args).toContain(base)
          writeFileSync(join(options.cwd, "turbo.json"), previousConfig)
          return result("")
        default: throw new Error("unexpected Git command")
      }
    }
    expect(args).toContain("--dry=json")
    if (!before) {
      expect(args).toContain("--affected")
      expect(options.env).toMatchObject({ TURBO_SCM_BASE: base, TURBO_SCM_HEAD: head })
    } else {
      expect(args).not.toContain("--affected")
    }
    return result(JSON.stringify({ tasks: options.cwd === workspaceRoot ? after : before, globalCacheInputs: {} }))
  })
}

function select(plan = false, status = 0) {
  const output: string[] = []
  const errors: string[] = []
  vi.spyOn(console, "log").mockImplementation((line: string) => { output.push(line) })
  vi.spyOn(console, "error").mockImplementation((line: string) => { errors.push(line) })
  expect(main(plan ? ["--plan", base, head] : [base, head]), errors.join("\n")).toBe(status)
  return { output, errors }
}

const cases = [
  { path: "apps/mcp/src/index.ts", ids: mcpTasks },
  { path: "packages/contract/src/index.ts", ids: contractTasks },
  { path: "packages/test-kit/src/index.ts", ids: testKitTasks },
  { path: "docs/prototype/src/assets/samples/skeleton-load.mp4", ids: sampleInputTasks, checks: ["prototype"] },
  { path: "release-please-config.json", ids: tasks(build, kit) },
  { path: "docs/plan/page.md", ids: [], install: false },
  { path: "tsconfig.base.json", ids: toolchainTasks, checks: ["quality"] },
  { path: "_github/workflows/ci.yml", ids: [], checks: ["ci-affected"] },
  { path: "docs/evidence/issue-1/shot.png", ids: [], install: false },
  { path: "scripts/browser/index.ts", ids: [], checks: ["root-typecheck", "root-lint"] },
  { path: "scripts/quality/run.ts", ids: [], checks: ["root-typecheck", "root-lint", "quality"] },
  { path: "package.json", ids: [], checks: ["quality"] },
  { path: "packages/contract/src/index.ts", second: "packages/mark-engine/src/index.ts", ids: contractTasks },
]

it.effect.each(cases)("plans the complete SHA range for $path", ({ path, second, ids, checks = [], install = true }) =>
  Effect.sync(() => {
    setup({ paths: second ? [path, second] : [path], after: ids.toReversed().map((id) => node(id)) })
    const roots = checks.map((id) => `check ${id}`)
    expect(select(true).output).toEqual([`install ${String(install)}`, ...roots])
    expect(select().output).toEqual([...ids.map((id) => `task ${id}`), ...roots])
  }))

it.effect.each(["local-ci-workflow", "local-ci-plan", "local-ci-status", "local-ci-execution", "local-ci"])(
  "selects test-kit for the controller input %s", (file) => Effect.sync(() => {
    const paths = [`_github/scripts/commits/${file}.ts`]
    const selected = affected([kit], paths, true)
    setup({ paths, after: selected.map(({ taskId }) => node(taskId, [build])).concat(node(build)) })
    expect(select().output).toEqual([`task ${build}`, `task ${kit}`, "check ci-affected"])
  }))

const lint = node(`${web}#lint`)
const source = node(build)
const consumer = node(`${web}#build`, [build])
const end = node(`${mcp}#test`, [consumer.taskId])
const graph = [source, consumer, end, lint]
const changed = { ...source, resolvedTaskDefinition: { cache: false, inputs: [] } }
const rename = node(`${server}#lint`)
const chain = [build, consumer.taskId, end.taskId]
const full = allTasks.map((id) => id === kit ? node(id, [build], { "../../turbo.json": "old" }) : node(id))
const updated = full.map((task) => task.taskId === kit ? node(kit, [build], { "../../turbo.json": "new" }) : task)

const edits = [
  { label: "whitespace", before: full, after: updated, ids: [build, kit], previousConfig: config + "\n" },
  { label: "one definition", before: graph, after: [...graph.slice(0, 3), { ...lint, command: "new" }], ids: [lint.taskId] },
  { label: "transitive consumers", before: graph, after: [changed, consumer, end, lint], ids: chain },
  { label: "removed edge", before: graph, after: [changed, node(consumer.taskId), end, lint], ids: chain },
  { label: "add with prerequisites", before: [source, lint], after: graph, ids: chain },
  { label: "delete", before: graph, after: [node(consumer.taskId), end, lint], ids: [consumer.taskId, end.taskId] },
  { label: "rename", before: graph, after: [source, consumer, end, rename], ids: [rename.taskId] },
  { label: "mixed edits", before: graph, after: [source, node(consumer.taskId, [build], { shared: "1" }), end, lint],
    ids: chain, paths: ["shared"] },
  { label: "global", before: full, after: updated, ids: allTasks, previousConfig: '{"tasks":{},"globalEnv":["CI"]}' },
  { label: "empty definition", before: full.map((task) => task.taskId === kit ? { ...task, resolvedTaskDefinition: {} } : task), after: full, ids: allTasks },
  { label: "omitted registered base", before: full.filter((task) => task.taskId !== kit), after: full, ids: allTasks },
  { label: "unchanged", before: full, after: full, ids: [] },
  { label: "uncertain", before: graph, after: [{ ...source, inputs: undefined }, consumer, end, lint], ids: [...chain, lint.taskId] },
]

it.effect.each(edits)("compares resolved graphs for $label", (edit) =>
  Effect.sync(() => {
    if (edit.after.length < allTasks.length) {
      vi.spyOn(importedConfig, "turboConfig").mockImplementation((root) => ({
        tasks: Object.fromEntries((root === workspaceRoot ? edit.after : edit.before).map(({ taskId }) => [taskId, {}] as const)),
      }))
    }
    setup({ ...edit, paths: ["turbo.json", ...edit.paths ?? []] })
    expect(select().output).toEqual([...tasks(...edit.ids).map((id) => `task ${id}`), "check ci-affected"])
  }))

it.effect("keeps browser file selection narrow and follows changed prerequisite definitions", () =>
  Effect.sync(() => {
    const names = [`${testKit}#browser:image-pair`, `${testKit}#browser:app-shell`] as const
    const suites = names.map((id) => node(id, [build]))
    const before = [source, ...suites]
    const paths = ["turbo.json", "apps/web/other.ts"]
    const previousConfig = JSON.stringify({ ...JSON.parse(config) as object, tasks: Object.fromEntries(names.map((name) => [name, {}])) })
    setup({ paths, before, previousConfig, after: [node(build, [], { other: "2" }), ...suites] })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual([])
    setup({ paths, before, previousConfig, after: [changed, ...suites] })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual(suites)
    setup({ paths, previousConfig, before: before.slice(0, 2), after: before })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual(suites)
    setup({ paths, previousConfig: previousConfig.replace(`,"${names[1]}":{}`, ""), before: before.slice(0, 2), after: before })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual(suites.slice(1))
  }))

it.effect.each([
  { shallow: true, reason: "shallow" },
  { missing: base, reason: "not present" },
  { missing: head, reason: "not present" },
  { after: [source, source], reason: "duplicate" },
  { after: [consumer], reason: "invalid Turbo dependency" },
  { after: [node(build, [build])], reason: "invalid Turbo dependency" },
  { after: [{}], reason: "task list" },
])("rejects $reason before emitting tasks", (scenario) =>
  Effect.sync(() => {
    setup({ ...scenario, paths: ["turbo.json"], before: graph })
    const result = select(false, 2)
    expect(result.output).toEqual([])
    expect(result.errors.join(" ")).toContain(scenario.reason)
  }))
