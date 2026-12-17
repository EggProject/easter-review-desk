import { statSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { candidateRoots, localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect.each(candidateRoots.flatMap((layout) => ["no-install", "version"].map((scenario) => ({ layout, scenario }))))(
  "validates commits for a $scenario plan under $layout without installing", ({ layout, scenario }) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario, layout)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    const checkout = fixture.calls().match(/"([^"]+\/gates)"\]/u)?.[1]
    if (checkout === undefined) throw new Error("expected a disposable gates checkout")
    expect(checkout).toMatch(/\/review-desk-ci-[^/]+\/worker\/gates$/u)
    const { uid, gid } = statSync(root)
    expect(fixture.calls()).toContain(JSON.stringify(["docker", "run", "--rm", "--network", "none",
      "--user", [uid, gid].join(":"), "-v", `${checkout}:/repo:ro`, "-w", "/repo",
      "-e", "CI=true", "-e", "COMMITLINT_BIN=commitlint", "--entrypoint", "node",
      "commitlint/commitlint:21.3.0@sha256:62fd292ea9765218ae76b2db37d61d58b97ed11f1e15bc75d5419376e051ac5a",
      "--experimental-strip-types", `${layout}/scripts/commits/check.mts`, fixture.target, fixture.head]))
    expect(fixture.calls()).not.toContain('["bun","install"')
    if (scenario === "version") {
      expect(fixture.calls()).not.toContain('["bun"')
      if (layout === "_github") {
        expect(fixture.releaseProcesses().map((line) => line.includes('"github-release"') ? "github-release" : "release-pr"))
          .toEqual(["github-release", "release-pr"])
      } else {
        expect(fixture.releaseLog()).toContain("Skipped local release")
      }
    }
    expect(fixture.calls()).not.toContain("browser-plan.ts")
    expect(fixture.calls().includes('"--plan"')).toBe(scenario === "no-install")
  }), 25_000)

it.effect.each(candidateRoots)("runs root-only checks and browser integration under %s without affected Turbo tasks", (layout) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "root-only", layout)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expect(fixture.calls()).not.toContain('["bunx","turbo"')
    expect(fixture.calls()).not.toContain('["bun","run","browser"')
    expect(fixture.calls()).not.toContain('["docker"')
    expect(fixture.calls().split("\n").filter((line) => line.includes("check/run.ts"))).toEqual([
      JSON.stringify(["bun", "run", `${layout}/scripts/check/run.ts`, "ci-affected"]),
    ])
    expect(fixture.calls().match(/test:ci-browser/gu)).toHaveLength(1)
  }), 25_000)

it.effect("runs every group and a full headed smoke invocation with the workflow options", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "", "_github")
    const result = fixture.merge()
    const calls = fixture.calls()
    expect(result.status, result.stderr).toBe(0)
    expect(calls).toContain(JSON.stringify(["bun", "run", "_github/scripts/affected/browser-plan.ts", fixture.comparison, fixture.head]))
    expect(calls).toContain('["bunx","turbo","run","@scope/web#build"]')
    expect(calls).toContain('["bun","run","browser","ci-browser-smoke","browser/image-pair/","--update-snapshots=none","--trace","retain-on-failure","--output","/repo/browser-results/raw","--grep-invert"')
    expect(calls).toContain('["bun","run","browser","video-marks","--update-snapshots=none"')
    expect(calls).toContain('["bun","run","browser","ci-browser-smoke","--update-snapshots=none","--trace","retain-on-failure","--output","/repo/browser-results/raw"]')
  }), 25_000)

it.effect("fails a missing renamed script without attempting the current root", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "missing-candidate-script", "_github")
    const result = fixture.merge()
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain("missing candidate script _github/scripts/affected/select.ts")
    expect(fixture.calls()).not.toContain(".github/scripts/")
    expect(fixture.calls()).not.toContain("state=success")
    expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  }), 25_000)

it.effect("leaves integration to the selected test-kit test", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "test-kit")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.calls()).toContain('["bunx","turbo","run","test","--affected","--concurrency=1"]')
  expect(fixture.calls()).not.toContain("test:ci-browser")
}), 25_000)

it.effect("runs standalone diagnostics without authenticating for release", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "no-install", "_github")
  const result = fixture.diagnostic()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.report()).toContain('"verdict": "success"')
  expect(fixture.calls()).not.toContain(fixture.authCall)
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.releaseProcesses()).toEqual([])
}), 25_000)
