import { ci, planner } from "../../../../.github/scripts/config.ts"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { needsDependencies } from "../../../../.github/scripts/affected/select.ts"
import { expect, it } from "@effect/vitest"
import { isTurboRootInput, turboRootInputs } from "../../../../.github/scripts/affected/turbo-inputs.ts"
import { workspaceRoot } from "./workspace.ts"

it.effect("reads the root inputs of the task graph and matches changed paths against them", () =>
  Effect.sync(() => {
    const inputs = turboRootInputs(workspaceRoot)

    expect(inputs).toContain("release-please-config.json")
    expect(inputs).toContain("docs/prototype/src/assets/samples/**")
    expect(isTurboRootInput("release-please-config.json", inputs)).toBe(true)
    expect(isTurboRootInput(`${ci.root.prototype}/src/assets/samples/skeleton-load.mp4`, inputs)).toBe(true)
    expect(isTurboRootInput("README.md", inputs)).toBe(false)
  }))

function inputsFor(config: unknown) {
  const folder = mkdtempSync(join(tmpdir(), "root-inputs-"))
  try {
    writeFileSync(join(folder, planner.graph), JSON.stringify(config))
    return turboRootInputs(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

it.effect("installs for a global dependency alone", () =>
  Effect.sync(() => {
    const inputs = inputsFor({ tasks: {}, globalDependencies: ["policy.txt", "shared/**"] })
    expect(needsDependencies(["policy.txt"], [], [], inputs)).toBe(true)
    expect(needsDependencies(["shared/file"], [], [], inputs)).toBe(true)
    expect(needsDependencies(["unmatched"], [], [], inputs)).toBe(false)
  }))

it.effect.each([
  {}, { tasks: [] }, { tasks: { build: [] } }, { tasks: { build: { inputs: [1] } } },
  { tasks: {}, globalDependencies: "file" }, { tasks: {}, globalDependencies: [null] },
])("rejects malformed configuration %#", (config) =>
  Effect.sync(() => {
    expect(() => inputsFor(config)).toThrow(`${planner.graph} has no task list`)
  }))
