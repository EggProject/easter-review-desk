import { planner, telemetry } from "../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { fixtureWorkspaces, run, turboBin, withFixtureEffect } from "../src/fixture.ts"

it.effect("turns a stale manifest and lockfile pair into a difference after regeneration", () =>
  withFixtureEffect((fixture) => {
    fixture.write(
      planner.manifest,
      JSON.stringify(
        {
          private: true,
          packageManager: "bun@1.4.5",
          workspaces: [...fixtureWorkspaces, "packages/late"],
        },
        null,
        2,
      ),
    )
    fixture.write(
      `packages/late/${planner.manifest}`,
      JSON.stringify({ name: "@easter-review-desk/late", scripts: { build: "echo build late" } }, null, 2),
    )
    fixture.write("packages/late/src/index.ts", "export {}\n")

    const frozen = run("bun", ["install", "--frozen-lockfile"], fixture.root)
    expect(frozen.status).not.toBe(0)
    expect(`${frozen.stdout}\n${frozen.stderr}`).toContain("lockfile is frozen")

    const regenerated = run("bun", ["install", "--lockfile-only"], fixture.root)
    expect(regenerated.status, regenerated.stderr).toBe(0)

    const diff = run("git", ["diff", "--exit-code", "--", planner.lockfile], fixture.root)
    expect(diff.status).not.toBe(0)
    expect(diff.stdout).toContain("packages/late")
  }))

it.effect("installs frozen on a clean checkout, builds the affected task and reuses the cache", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/domain-schemas/src/index.ts", "changed\n")
    const head = fixture.commit("domain change")

    const frozen = run("bun", ["install", "--frozen-lockfile"], fixture.root)
    expect(frozen.status, frozen.stderr).toBe(0)

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      [planner.baseVariable]: base,
      [planner.headVariable]: head,
      ...telemetry,
    }
    // A forced outer validation must still exercise the nested cache hit.
    delete env.TURBO_FORCE
    // On GitHub, Turbo groups the output and leaves the task name out of the line with the cache state.
    delete env.GITHUB_ACTIONS
    const first = run(turboBin, ["run", "build", planner.affectedFlag], fixture.root, env)
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain("build @easter-review-desk/domain-schemas")

    const second = run(turboBin, ["run", "build", planner.affectedFlag], fixture.root, env)
    expect(second.status, second.stderr).toBe(0)
    // The deployment build makes an image and no file, so it always runs.
    expect(second.stdout).toContain("@easter-review-desk/deploy:build: cache bypass")
    expect(second.stdout).toContain("@easter-review-desk/domain-schemas:build: cache hit")
    expect(second.stdout).not.toContain("cache miss")

    const tracked = run("git", ["status", "--porcelain", "--untracked-files=no"], fixture.root)
    expect(tracked.status, tracked.stderr).toBe(0)
    expect(tracked.stdout).toBe("")
  }))
