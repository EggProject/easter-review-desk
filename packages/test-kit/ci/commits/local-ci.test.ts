import { existsSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { localCiFixture, run, scripts, withProcessFixture } from "./process-fixture.ts"

for (const entrypoint of ["local-ci", "merge-pr"]) {
  it.effect.each([
    { args: [] }, { args: ["--auto"] }, { args: ["--help"] },
  ])(`${entrypoint} prints usage without calling GitHub for $args`, ({ args }) => withProcessFixture((root) => {
    const bun = run("bun", ["--print", "process.execPath"], root).stdout.trim()
    writeFileSync(join(root, "gh"), "#!/bin/sh\necho called >> calls\nexit 1\n", { mode: 0o755 })
    const script = `${entrypoint}.ts`
    const result = run(bun, [join(scripts, script), ...args], root, {
      PATH: root, HOME: root, REVIEW_DESK_CI_STATUS_TOKEN: "fake-status-token",
    })
    expect(result.status).toBe(1)
    expect(result.stdout).toBe("")
    const command = `bun _github/scripts/commits/${script} <pr-number>`
    expect(result.stderr).toBe(`usage: ${command}\nREVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)" ${command}\n`)
    expect(existsSync(join(root, "calls"))).toBe(false)
  }))
}

it.effect("validates ordinary commits without installing when the plan needs no dependencies", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "no-install")
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    const checkout = fixture.calls().match(/"-v","([^"]+\/gates):\/repo:ro"/u)?.[1]
    if (checkout === undefined) throw new Error("expected a disposable gates checkout")
    expect(checkout).toMatch(/\/review-desk-ci-[^/]+\/worker\/gates$/u)
    const { uid, gid } = statSync(root)
    expect(fixture.calls()).toContain(JSON.stringify(["docker", "run", "--rm", "--network", "none",
      "--user", [uid, gid].join(":"), "-v", `${checkout}:/repo:ro`, "-w", "/repo",
      "-e", "CI=true", "-e", "COMMITLINT_BIN=commitlint", "--entrypoint", "node",
      "commitlint/commitlint:21.3.0@sha256:62fd292ea9765218ae76b2db37d61d58b97ed11f1e15bc75d5419376e051ac5a",
      "--experimental-strip-types", "_github/scripts/commits/check.mts", fixture.target, fixture.head]))
    expect(fixture.calls()).not.toContain('["bun","install"')
    expect(fixture.calls()).not.toContain("browser-plan.ts")
    expect(fixture.calls()).toContain('"--plan"')
  }), 25_000)

it.effect("runs root-only checks and browser integration without affected Turbo tasks", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "root-only")
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expect(fixture.calls()).not.toContain('["bunx","turbo"')
    expect(fixture.calls()).not.toContain('["bun","run","browser"')
    expect(fixture.calls()).not.toContain('["docker"')
    expect(fixture.calls().split("\n").filter((line) => line.includes("check/run.ts"))).toEqual([
      JSON.stringify(["bun", "run", "_github/scripts/check/run.ts", "ci-affected"]),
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
    expect(calls.match(/\["bunx","turbo","run","@scope\/web#build","--only","--cache=local:w","--summarize"\]/gu)).toHaveLength(1)
    expect(calls).toContain('["bun","run","browser","ci-browser-smoke","browser/video-marks/","--update-snapshots=none","--trace","retain-on-failure","--output","/repo/browser-results/raw","--grep-invert"')
    expect(calls).toContain('["bun","run","browser","image-pair","--update-snapshots=none"')
    expect(calls).toContain('["bun","run","browser","ci-browser-smoke","--update-snapshots=none","--trace","retain-on-failure","--output","/repo/browser-results/raw","--reporter=list,json"]')
  }), 25_000)

it.effect("rejects a missing local script without trying the retired root", () =>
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
  expect(fixture.calls()).toContain(JSON.stringify(["bunx", "turbo", "run", "@easter-review-desk-mcp/test-kit#test",
    "--only", "--cache=local:w", "--summarize", "--concurrency=1"]))
  expect(fixture.calls()).not.toContain("test:ci-browser")
  expect(fixture.calls()).not.toContain("check/run.ts")
  expect(fixture.report()).toContain('"coveredChecks": [\n      "ci-affected"\n    ]')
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

it.effect("executes exactly the planned task IDs one kind at a time and reuses the verified build in every browser job", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "exact")
    const result = fixture.diagnostic()
    expect(result.status, result.stderr).toBe(0)
    const turbo = fixture.calls().split("\n").filter((line) => line.includes('"--summarize"'))
    expect(turbo).toEqual([
      JSON.stringify(["bunx", "turbo", "run", "@scope/server#build", "@scope/web#build", "--only", "--cache=local:w", "--summarize"]),
      JSON.stringify(["bunx", "turbo", "run", "@scope/web#test", "--only", "--cache=local:w", "--summarize", "--concurrency=1"]),
    ])
    expect(fixture.calls()).not.toContain('"--affected"')
    const { plan } = JSON.parse(fixture.report()) as { plan: { artifacts: Record<string, Record<string, number>> } }
    expect(plan.artifacts).toEqual({
      checkout: { produced: 1, materialized: 1, rejected: 0, bypassed: 0 },
      install: { produced: 1, materialized: 6, rejected: 0, bypassed: 0 },
      image: { produced: 1, materialized: 0, rejected: 0, bypassed: 0 },
      build: { produced: 2, materialized: 2, rejected: 0, bypassed: 0 },
    })
    expect(fixture.calls().match(/\["bun","install","--frozen-lockfile"/gu)).toHaveLength(1)
    expect(fixture.calls().match(/"clone"/gu)).toHaveLength(1)
    const states = new Set(fixture.calls().split("\n").filter((line) => line.startsWith("job state "))
      .map((line) => line.split("/.jobs/")[1]))
    expect([...states].sort()).toEqual(["browser-1", "browser-2", "browser-3", "browser-4", "checkout", "gates", "headed-smoke", "install-for-gates", "plan"])
  }), 25_000)

it.effect.each([
  { scenario: "turbo-missing", diagnostic: "Turbo executed task set differs from the plan" },
  { scenario: "turbo-extra", diagnostic: "Turbo executed task set differs from the plan" },
  { scenario: "turbo-hit", diagnostic: "did not execute @scope/server#build successfully (exit 0, cache HIT)" },
  { scenario: "dirty-copy", diagnostic: "checkout is dirty, attached or has the wrong revisions" },
])("rejects $scenario instead of accepting unplanned or unverified work", ({ scenario, diagnostic }) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.diagnostic()
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(diagnostic)
    expect(fixture.report()).toContain('"verdict": "error"')
    expect(fixture.workspaces()).toEqual([])
  }), 25_000)

it.effect("reports the verified parallel workflow digest in standalone CI", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "workflow-parallel")
  const result = fixture.diagnostic()
  expect(result.status, result.stderr).toBe(0)
  const report: unknown = JSON.parse(fixture.report())
  expect(report).toMatchObject({
    head: fixture.head,
    workflowPath: "_github/workflows/ci.yml",
    workflowSha256: "062dc43fbd3bbc0c229cf00cd8187bcc6195f7675df52d7aa79b8752efadef36",
    verdict: "success",
  })
}))
