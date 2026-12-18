import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { needsDependencies } from "../../../../_github/scripts/affected/select.ts"
import { rootChecks } from "../../../../_github/scripts/affected/root-checks.ts"

const workspaces = [
  "apps/web",
  "apps/server",
  "apps/mcp",
  "docs/extension/product",
  "packages/contract",
  "packages/mark-engine",
  "packages/test-kit",
]

const rootInputs = [
  "docs/prototype/src/assets/samples/**",
  "release-please-config.json",
  "tsconfig.base.json",
]

it.effect("maps changed root files to the checks that read them", () =>
  Effect.sync(() => {
    expect(rootChecks([])).toEqual([])
    expect(rootChecks(["apps/mcp/src/index.ts"])).toEqual([])
    expect(rootChecks(["docs/evidence/issue-1/shot.png"])).toEqual([])
    expect(rootChecks(["scripts/browser/index.ts"])).toEqual(["root-typecheck", "root-lint"])
    expect(rootChecks(["scripts/warnings/vite.mts"])).toEqual(["root-typecheck", "root-lint", "ci-affected"])
    expect(rootChecks(["scripts/quality/run.ts"])).toEqual(["root-typecheck", "root-lint", "quality"])
    expect(rootChecks(["tsconfig.base.json"])).toEqual(["quality"])
    expect(rootChecks(["eslint.config.mjs"])).toEqual(["quality"])
    expect(rootChecks(["package.json"])).toEqual(["quality"])
    expect(rootChecks(["turbo.json"])).toEqual(["ci-affected"])
    expect(rootChecks(["_github/workflows/ci.yml"])).toEqual(["ci-affected"])
    expect(rootChecks(["_github/scripts/affected/select.ts"])).toEqual(["ci-affected"])
    expect(rootChecks(["docs/prototype/src/index.html"])).toEqual(["prototype"])
    expect(rootChecks(["scripts/quality/run.ts", "docs/prototype/src/index.html", "tsconfig.base.json"])).toEqual([
      "root-typecheck",
      "root-lint",
      "quality",
      "prototype",
    ])
  }))

it.effect("needs dependencies only when some work can be selected", () =>
  Effect.sync(() => {
    expect(needsDependencies(["docs/evidence/issue-1/shot.png"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["docs/plan/page.md"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["README.md"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["apps/mcp/src/index.ts"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["docs/extension/product/src/index.ts"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["bun.lock"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["turbo.json"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["release-please-config.json"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["docs/prototype/src/assets/samples/skeleton-load.mp4"], [], workspaces, rootInputs)).toBe(
      true,
    )
    expect(needsDependencies(["docs/prototype/src/index.html"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["policy.txt"], [], workspaces, ["policy.txt"])).toBe(true)
    expect(needsDependencies(["elsewhere.txt"], [], workspaces, ["policy.txt"])).toBe(false)
    expect(needsDependencies(["README.md"], ["quality"], workspaces, rootInputs)).toBe(true)
  }))
