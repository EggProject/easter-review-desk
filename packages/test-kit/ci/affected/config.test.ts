import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Effect } from "effect"
import { checks, ci, decodeConfig, planner } from "../../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { planConsumers, run, withFixtureEffect, workspaceRoot } from "./fixture.ts"

it.effect("reports each planner failure for an absent revision", () =>
  withFixtureEffect(async (fixture) => {
    const missing = "0".repeat(40)
    const results = await planConsumers(fixture.root, missing, fixture.head)
    expect(results).toHaveLength(3)
    for (const result of results) {
      expect(result.status, result.stderr).not.toBe(0)
      expect(result.stderr).toContain(`the base commit ${missing} is not present`)
      expect(result.stdout).toBe("")
    }
  }))

it.effect.each(["config.json", "config.ts", "check/run.ts", "check/hosted.ts"])("selects the CI consumers for %s alone", (file) =>
  withFixtureEffect(async (fixture) => {
    const path = `.github/scripts/${file}`
    for (const dependency of ["config.ts", "config.json", "affected/root-checks.ts", "check/run.ts"]) {
      const input = ".github/scripts/" + dependency
      fixture.write(input, readFileSync(join(workspaceRoot, input), "utf8"))
    }
    fixture.write("packages/test-kit/ci/affected/consumer.test.ts", 'import "../../../../.github/scripts/check/run.ts"')
    if (file === "check/hosted.ts") {
      fixture.write(path, "export {}")
      fixture.write("packages/test-kit/ci/hosted.test.ts", 'import "../../../.github/scripts/check/hosted.ts"')
    }
    const base = fixture.commit("consumer")
    fixture.append(path, "\n")
    const head = fixture.commit(file)
    const [plan, result, browser] = await planConsumers(fixture.root, base, head)
    expect(plan.status, plan.stderr).toBe(0)
    expect(plan.install).toBe("true")
    expect(plan.checks).toEqual([checks.lint, checks.affected])
    expect(result.status, result.stderr).toBe(0)
    expect(browser.status, browser.stderr).toBe(0)
    expect(browser.stdout).toBe('{"include":[]}\n')
    const expected: string[] = []
    if (file === "check/hosted.ts") expected.push("test-kit#test")
    if (file.endsWith(".ts")) expected.push("test-kit#typecheck")
    expect(result.tasks).toEqual(expected.sort().map((task) => `@easter-review-desk/${task}`))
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
    { themeScreenShards: 1.5 }, { themeScreenShards: 0 }, { themeScreenShards: undefined },
    { maxHostedBrowserGroups: 0 }, { maxHostedVerificationGroups: 0 }, { hostedBrowserTestsPerGroup: 0 },
    { maxBrowserGroups: 0 }, { maxBrowserGroups: 1.5 }, { maxBufferBytes: -1 },
    { maxBufferBytes: Number.MAX_SAFE_INTEGER + 1 }, { maxBufferBytes: "1" },
    { selectionFlag: "--plan" }, { selectionFlag: undefined }, { planFlag: "--other" }, { planFlag: undefined }, { extra: false }, { localTurbo: "../turbo" },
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
    for (const script of ["config.ts", "test-inputs.json", "affected/test-files.ts", "affected/test-plan.ts", "affected/browser-plan.ts", "affected/root-checks.ts", "affected/git-range.mts",
      "affected/select.ts", "affected/vitest-plan.ts", "affected/turbo-inputs.ts", "affected/turbo-tasks.ts", "check/run.ts"]) {
      fixture.write(`${folder}/${script}`, readFileSync(join(workspaceRoot, ".github/scripts", script), "utf8"))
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

it.effect("checks every controller field and freezes command sequences", () => Effect.sync(() => {
  const decode = (changes: Record<string, unknown>) =>
    decodeConfig(JSON.stringify({ ...ci, controller: { ...ci.controller, ...changes } })).controller
  expect(decode({})).toEqual(ci.controller)
  for (const [key, value] of Object.entries(ci.controller)) {
    for (const invalid of [undefined, null, false, "", [], -1]) {
      expect(() => decode({ [key]: invalid }), key).toThrow()
    }
    if (Array.isArray(value)) expect(Object.isFrozen(value)).toBe(true)
  }
  for (const change of [
    { extra: true }, { lock: ci.controller.guard }, { bootstrap: "a".repeat(39) },
    { guard: ci.controller.lock + ".next" }, { approval: ci.controller.lock + ".retired/file" },
    { approval: ci.controller.guard + "/file" }, { lock: ci.controller.guard + "-journal" },
    { lock: ci.controller.guard + "-wal" }, { approval: ci.controller.guard + "-shm" },
    { repository: "../other" }, { state: "../state" }, { remote: "--help" },
    { readDelaysMs: [0] }, { mergeDelayMs: 2 ** 31 },
    { mergeRetries: 0.1 }, { browserSlots: 0 }, { browserSlots: 5 },
    ...[{ host: 0 }, { docker: 1.5 }, { perJob: 11 }, { host: 3 }, { docker: 3 }, { extra: true },
      { perJob: undefined }, { host: "18" }].map(change => ({ browserWorkers: { ...ci.controller.browserWorkers, ...change } })),
    { themeScreenSlots: 0 }, { themeScreenSlots: 5 }, { themeScreenSlots: 1.5 },
    { browserSlots: 1, themeScreenSlots: 4, browserWorkers: { host: 3, docker: 4, perJob: 2 } },
    { themeScreenFiles: [...ci.controller.themeScreenFiles, ...ci.controller.themeScreenFiles] },
    ...["", "other", ".spec.ts", "../name.spec.ts", "nested/name.spec.ts", "-bad.spec.ts", "bad-.spec.ts",
      "bad--name.spec.ts", "bad_name.spec.ts", "Name.spec.ts", "name.SPEC.ts", "name.test.ts", "name.spec.js",
      "name.spec.tsx", "name.spec.ts ", null, 1].map(file => ({ themeScreenFiles: [file] })),
    { inspection: [...ci.controller.inspection].reverse() }, { squash: ["--merge"] },
  ]) expect(() => decode(change)).toThrow()
  const alternate = {
    readDelaysMs: [1, 2 ** 31 - 1], mergeRetries: 0, mergeDelayMs: 1, browserSlots: 1, themeScreenSlots: 1,
    themeScreenFiles: ["example-2.spec.ts"],
    repository: "team/project", remote: "upstream", state: ".local/alternate", lock: "owner",
    guard: "guard.db", approval: "allowed", bootstrap: "a".repeat(40),
  }
  expect(decode(alternate)).toMatchObject(alternate)
}))

it.effect("requires disjoint discovery folders and an owned planner subtree", () => Effect.sync(() => {
  const decode = (discovery: unknown) => decodeConfig(JSON.stringify({ ...ci, planner: { ...planner, discovery } }))
  for (const change of [{ extension: [] }, { testKit: ["ci", "ci/affected"] }, { affected: "../outside" },
    { affected: "outside/tests" }, { extension: ["test", "test"] }]) {
    expect(() => decode({ ...planner.discovery, ...change })).toThrow()
  }
  expect(() => decode(undefined)).toThrow()
}))

it.effect("checks every audit field, and accepts neither a pattern nor an exception of another lockfile", () => Effect.sync(() => {
  const decode = (changes: Record<string, unknown>) => decodeConfig(JSON.stringify({ ...ci, audit: { ...ci.audit, ...changes } })).audit
  const { exceptions, excludedLockFiles, npmLockFiles } = ci.audit
  expect(decode({})).toEqual(ci.audit)
  for (const key of Object.keys(ci.audit)) {
    for (const invalid of [undefined, null, false, "", -1, [""], {}]) expect(() => decode({ [key]: invalid }), key).toThrow()
  }
  for (const change of [
    { extra: true }, { registry: "http://registry.npmjs.org/" }, { registry: "https://registry.npmjs.org" },
    ...["docs/*/package-lock.json", "docs/**", "docs/prototype/", "docs/{a,b}/bun.lock", "docs/prototype/package-lock.jso?", "../package-lock.json", "/package-lock.json"]
      .map(path => ({ excludedLockFiles: [path] })),
    { excludedLockFiles: [...excludedLockFiles, ...excludedLockFiles] }, { excludedLockFiles: [exceptions.lockFile] },
    { npmLockFiles: [] }, { bunLockFiles: npmLockFiles }, { npmLockFiles: ["folder/package-lock.json"] },
    { toleratedSeverities: ["info", "low", "moderate", "high"] }, { auditLevel: "critical" },
    { vulnerablePackage: { name: "--help", version: "0.1.1" } }, { vulnerablePackage: { name: "tool", version: "latest" } },
    { oldestNpm: "11" }, { environment: ["path"] }, { environment: ["PATH", "PATH"] },
    ...["tar", "high", "GHSA-*", "CVE-2026-12345", "GHSA-25mm-r35j", "ghsa-25mm-r35j-6hgm", "1112918"]
      .map(advisory => ({ exceptions: { ...exceptions, advisories: [advisory] } })),
    { exceptions: { ...exceptions, advisories: [...exceptions.advisories, ...exceptions.advisories] } },
    { exceptions: { ...exceptions, lockFile: "docs/extension/package-lock.json" } }, { exceptions: { ...exceptions, lockFile: "other-bun.lock" } },
  ]) expect(() => decode(change), JSON.stringify(change)).toThrow()
  const empty = { excludedLockFiles: [], exceptions: { lockFile: "folder/bun.lock", advisories: [] } }
  expect(decode(empty)).toMatchObject(empty)
}))

it.effect("excludes only the lockfile of the prototype", () => Effect.sync(() => {
  expect(ci.audit.excludedLockFiles).toEqual(["docs/prototype/package-lock.json"])
}))
