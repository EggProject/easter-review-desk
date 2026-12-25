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
  ".releaserc.json",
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

it.effect("selects the skill tests for every file of a skill's scripts folder", () =>
  Effect.sync(() => {
    for (const path of ["tool.mjs", "tool", "test/tool.test.mjs", "test/fixtures/reply.json", "test/fixtures/.hidden/page.md"]) {
      expect(rootChecks([`.agents/skills/alpha/scripts/${path}`]), path).toEqual([checks.skillTests])
    }
    for (const path of [
      ".agents/skills/alpha/SKILL.md", ".agents/skills/alpha/references/scripts.md", ".agents/skills/alpha/other/scripts/tool.mjs",
      ".agents/skills/scripts", "other/alpha/scripts/tool.mjs",
    ]) {
      expect(rootChecks([path]), path).toEqual([])
    }
  }))

it.effect("selects the skill tests for each file outside the scripts folders that a skill test reads", () =>
  Effect.sync(() => {
    for (const path of [
      ".agents/config/models.json",
      ".agents/skills/model-routing/references/models.md",
      ".agents/skills/clauder-worker/worker-config.json",
      ".agents/skills/clauder-worker/references/worker-rules.md",
      ".agents/skills/engineering-principles/SKILL.md",
      ".agents/skills/engineering-principles/source/principles.hu.json",
    ]) {
      expect(rootChecks([path]), path).toEqual([checks.skillTests])
    }
    expect(rootChecks([".agents/skills/model-routing/SKILL.md", ".agents/config/folders.json"])).toEqual([])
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
    expect(needsDependencies([".releaserc.json"], [], workspaces, rootInputs)).toBe(true)
    expect(needsDependencies([`${ci.root.prototype}/src/assets/samples/skeleton-load.mp4`], [], workspaces, rootInputs)).toBe(
      true,
    )
    expect(needsDependencies([`${ci.root.prototype}/src/index.html`], [], workspaces, rootInputs)).toBe(false)
    expect(needsDependencies(["policy.txt"], [], workspaces, ["policy.txt"])).toBe(true)
    expect(needsDependencies(["elsewhere.txt"], [], workspaces, ["policy.txt"])).toBe(false)
    expect(needsDependencies(["README.md"], [checks.quality], workspaces, rootInputs)).toBe(true)
  }))
