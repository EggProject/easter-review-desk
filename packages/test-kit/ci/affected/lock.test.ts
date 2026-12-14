import { expect, it } from "@effect/vitest"
import { fixtureWorkspaces, run, turboBin, withFixtureEffect } from "./fixture.ts"

it.effect("turns a stale manifest and lockfile pair into a difference after regeneration", () =>
  withFixtureEffect((fixture) => {
    fixture.write(
      "package.json",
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
      "packages/late/package.json",
      JSON.stringify({ name: "@easter-review-desk-mcp/late", scripts: { build: "echo build late" } }, null, 2),
    )
    fixture.write("packages/late/src/index.ts", "export {}\n")

    const frozen = run("bun", ["install", "--frozen-lockfile"], fixture.root)
    expect(frozen.status).not.toBe(0)
    expect(`${frozen.stdout}\n${frozen.stderr}`).toContain("lockfile is frozen")

    const regenerated = run("bun", ["install", "--lockfile-only"], fixture.root)
    expect(regenerated.status, regenerated.stderr).toBe(0)

    const diff = run("git", ["diff", "--exit-code", "--", "bun.lock"], fixture.root)
    expect(diff.status).not.toBe(0)
    expect(diff.stdout).toContain("packages/late")
  }), 30_000)

it.effect("installs frozen on a clean checkout, builds the affected task and reuses the cache", () =>
  withFixtureEffect((fixture) => {
    const base = fixture.head
    fixture.append("packages/contract/src/index.ts", "changed\n")
    const head = fixture.commit("contract change")

    const frozen = run("bun", ["install", "--frozen-lockfile"], fixture.root)
    expect(frozen.status, frozen.stderr).toBe(0)

    const env = {
      ...process.env,
      TURBO_SCM_BASE: base,
      TURBO_SCM_HEAD: head,
      TURBO_TELEMETRY_DISABLED: "1",
      DO_NOT_TRACK: "1",
    }
    const first = run(turboBin, ["run", "build", "--affected"], fixture.root, env)
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain("build @easter-review-desk-mcp/contract")

    const second = run(turboBin, ["run", "build", "--affected"], fixture.root, env)
    expect(second.status, second.stderr).toBe(0)
    expect(second.stdout).toContain("FULL TURBO")

    const tracked = run("git", ["status", "--porcelain", "--untracked-files=no"], fixture.root)
    expect(tracked.status, tracked.stderr).toBe(0)
    expect(tracked.stdout).toBe("")
  }), 30_000)
