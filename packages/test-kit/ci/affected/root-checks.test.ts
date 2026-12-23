import { checks, ci, planner } from "../../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { needsDependencies } from "../../../../.github/scripts/affected/select.ts"
import { rootChecks } from "../../../../.github/scripts/affected/root-checks.ts"

const workspaces = [
  "apps/web",
  "apps/server",
  "apps/extension",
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
    expect(rootChecks(["apps/server/src/mcp/index.ts"])).toEqual([])
    expect(rootChecks(["docs/evidence/issue-1/shot.png"])).toEqual([])
    expect(rootChecks([`${ci.root.scripts}/browser/index.ts`])).toEqual([checks.typecheck, checks.lint])
    expect(rootChecks([`${ci.root.scripts}/${ci.root.warningPolicy}`])).toEqual([checks.typecheck, checks.lint, checks.affected])
    expect(rootChecks([`${ci.root.scripts}/${ci.root.qualityDir}/run.ts`])).toEqual([checks.typecheck, checks.lint, checks.quality])
    expect(rootChecks(["tsconfig.base.json"])).toEqual([checks.quality])
    expect(rootChecks(["eslint.config.mjs"])).toEqual([checks.quality])
    expect(rootChecks([planner.manifest])).toEqual([checks.quality])
    expect(rootChecks([planner.graph])).toEqual([checks.affected])
    expect(rootChecks([".github/workflows/ci.yml"])).toEqual([checks.affected])
    expect(rootChecks([".github/scripts/affected/select.ts"])).toEqual([checks.lint, checks.affected])
    expect(rootChecks([`${ci.root.prototype}/src/index.html`])).toEqual([checks.prototype])
    expect(rootChecks([`${ci.root.scripts}/${ci.root.qualityDir}/run.ts`, `${ci.root.prototype}/src/index.html`, "tsconfig.base.json"])).toEqual([
      checks.typecheck,
      checks.lint,
      checks.quality,
      checks.prototype,
    ])
  }))

it.effect("needs dependencies only when some work can be selected", () =>
  Effect.sync(() => {
    expect(needsDependencies(["docs/evidence/issue-1/shot.png"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["docs/plan/page.md"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["README.md"], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["apps/server/src/mcp/index.ts"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["apps/extension/src/index.ts"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies([planner.lockfile], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies([planner.graph], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies(["release-please-config.json"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies([`${ci.root.prototype}/src/assets/samples/skeleton-load.mp4`], [], workspaces, rootInputs)).toBe(
      true,
    )
    expect(needsDependencies([`${ci.root.prototype}/src/index.html`], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["policy.txt"], [], workspaces, ["policy.txt"])).toBe(true)
    expect(needsDependencies(["elsewhere.txt"], [], workspaces, ["policy.txt"])).toBe(false)
    expect(needsDependencies(["README.md"], [checks.quality], workspaces, rootInputs)).toBe(true)
  }))
