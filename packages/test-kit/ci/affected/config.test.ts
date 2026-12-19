import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Effect } from "effect"
import { checks, ci, decodeConfig, planner } from "../../../../_github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { run, select, turboBin, withFixtureEffect, workspaceRoot } from "./fixture.ts"

it.effect.each(["config.json", "config.ts", "check/run.ts"])("selects the CI consumers for %s alone", (file) =>
  withFixtureEffect((fixture) => {
    const path = `_github/scripts/${file}`
    fixture.write(path, readFileSync(join(workspaceRoot, path), "utf8"))
    const head = fixture.commit(file)
    const plan = select(fixture.root, [planner.planFlag, fixture.head, head])
    expect(plan.status, plan.stderr).toBe(0)
    expect(plan.install).toBe("true")
    expect(plan.checks).toEqual([checks.affected])
    const result = select(fixture.root, [fixture.head, head])
    expect(result.status, result.stderr).toBe(0)
    const browser = run("bun", [join(workspaceRoot, "_github/scripts/affected/browser-plan.ts"), fixture.head, head],
      fixture.root, { ...process.env, [planner.turboOverride]: turboBin })
    expect(browser.status, browser.stderr).toBe(0)
    expect(browser.stdout).toBe('{"include":[]}\n')
    const expected = ["contract#build", "test-kit#test"]
    if (file.endsWith(".ts")) {
      expected.push("contract#typecheck", "mark-engine#typecheck", "mcp#typecheck",
        "server#typecheck", "test-kit#typecheck", "web#typecheck")
    }
    expect(result.tasks).toEqual(expected.sort().map((task) => `@easter-review-desk-mcp/${task}`))
  }))

it.effect.each([
  "{", "null", "[]", "{}", JSON.stringify({ ...ci, extra: true }),
  JSON.stringify({ ...ci, checks: { ...checks, quality: checks.lint } }),
  JSON.stringify({ ...ci, root: { ...ci.root, prototypeSteps: [[]] } }),
  ...[
    { compiler: ["--help"] }, { compiler: [".."] }, { prototypeSteps: [["--version"]] },
    { prototypeSteps: [["run"]] }, { prototypeSteps: [["run", "--help"]] },
    { project: ci.root.fixtures }, { warningPolicy: ci.root.qualityDir },
    { testKit: planner.manifest }, { prototype: planner.graph + "/nested" },
  ].map((change) => JSON.stringify({ ...ci, root: { ...ci.root, ...change } })),
  ...[
    { maxBrowserGroups: 0 }, { maxBrowserGroups: 1.5 }, { maxBufferBytes: -1 },
    { maxBufferBytes: Number.MAX_SAFE_INTEGER + 1 }, { maxBufferBytes: "1" },
    { planFlag: "--other" }, { planFlag: undefined }, { extra: false }, { localTurbo: "../turbo" },
    { onlyFlag: planner.affectedFlag }, { baseVariable: planner.headVariable },
    { cloneFlags: ["--bare"] }, { onlyFlag: "--help" }, { turboOverride: "PATH" },
    { cloneFlags: [null] }, { telemetry: { ...planner.telemetry, DO_NOT_TRACK: "2" } },
  ].map((change) => JSON.stringify({ ...ci, planner: { ...planner, ...change } })),
])("rejects invalid CI configuration %#", (source) =>
  Effect.sync(() => {
    expect(() => decodeConfig(source)).toThrow()
  }))

it.effect("freezes the decoded settings and preserves zero telemetry switches", () =>
  Effect.sync(() => {
    const value = decodeConfig(JSON.stringify({
      ...ci, planner: { ...planner, maxBrowserGroups: 1, maxBufferBytes: 1,
        telemetry: { TURBO_TELEMETRY_DISABLED: "0", DO_NOT_TRACK: "0" } },
    }))
    expect(value.planner).toMatchObject({ maxBrowserGroups: 1, maxBufferBytes: 1,
      telemetry: { TURBO_TELEMETRY_DISABLED: "0", DO_NOT_TRACK: "0" } })
    for (const part of [value, value.checks, value.planner, value.root.prototypeSteps, ...value.root.prototypeSteps]) {
      expect(Object.isFrozen(part)).toBe(true)
    }
  }))

it.effect("loads the bootstrap configuration beside the scripts before install and runs the configured check", () =>
  withFixtureEffect((fixture) => {
    const folder = "isolated"
    for (const script of ["config.ts", "affected/root-checks.ts", "affected/git-range.mts",
      "affected/select.ts", "affected/turbo-inputs.ts", "affected/turbo-tasks.ts", "check/run.ts"]) {
      fixture.write(`${folder}/${script}`, readFileSync(join(workspaceRoot, "_github/scripts", script), "utf8"))
    }
    fixture.write(`${folder}/config.json`, JSON.stringify({
      ...ci, checks: { ...checks, affected: "alternate" },
      root: { ...ci.root, ciDirs: ["isolated"], affectedScript: "probe" },
    }))
    fixture.write(`${ci.root.testKit}/${planner.manifest}`, JSON.stringify({ scripts: { probe: "echo ran-probe" } }))
    const head = fixture.commit("alternate configuration")
    const plan = run("bun", [`${folder}/affected/select.ts`, planner.planFlag, fixture.head, head], fixture.root)
    expect(plan.status, plan.stderr).toBe(0)
    expect(plan.stdout).toBe("install true\ncheck alternate\n")
    const result = run("bun", [`${folder}/check/run.ts`, "alternate"], fixture.root)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("ran-probe")
  }))
