import { expect, it } from "@effect/vitest"
import { isTurboRootInput, turboRootInputs } from "../../../../_github/scripts/affected/turbo-inputs.ts"
import { withFixtureEffect } from "./fixture.ts"

it.effect("reads the root inputs of the task graph and matches changed paths against them", () =>
  withFixtureEffect((fixture) => {
    const inputs = turboRootInputs(fixture.root)

    expect(inputs).toContain("release-please-config.json")
    expect(inputs).toContain("docs/prototype/src/assets/samples/**")
    expect(isTurboRootInput("release-please-config.json", inputs)).toBe(true)
    expect(isTurboRootInput("docs/prototype/src/assets/samples/skeleton-load.mp4", inputs)).toBe(true)
    expect(isTurboRootInput("README.md", inputs)).toBe(false)
  }), 20_000)

it.effect("rejects a task graph without a task list", () =>
  withFixtureEffect((fixture) => {
    fixture.write("turbo.json", "{}\n")

    expect(() => turboRootInputs(fixture.root)).toThrow("turbo.json has no task list")
  }), 20_000)
