import { checks, controller, planner } from "../../../../.github/scripts/config.ts"
import { existsSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { localCiFixture, run, scripts, withProcessFixture } from "./process-fixture.ts"

const suites = ["ci-browser-smoke", "html-anchor", "image-pair", "inbox", "video-marks"]
const groupCount = Math.min(suites.length, planner.maxBrowserGroups)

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
    const command = `bun .github/scripts/commits/${script} <pr-number>`
    const recipe = entrypoint === "local-ci" ? `REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)" ${command}\n` : ""
    expect(result.stderr).toBe(`usage: ${command}\n${recipe}`)
    expect(existsSync(join(root, "calls"))).toBe(false)
  }))
}

it.effect("validates ordinary commits without installing when the plan needs no dependencies", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "no-install")
    const result = fixture.diagnostic()
    expect(result.status, result.stderr).toBe(0)
    const checkout = fixture.calls().match(/"-v","([^"]+\/gates):\/repo:ro"/u)?.[1]
    if (checkout === undefined) throw new Error("expected a disposable gates checkout")
    expect(checkout).toMatch(/\/review-desk-ci-[^/]+\/worker\/gates$/u)
    const { uid, gid } = statSync(root)
    expect(fixture.calls()).toContain(JSON.stringify(["docker", "run", "--rm", "--network", "none",
      "--user", [uid, gid].join(":"), "-v", `${checkout}:/repo:ro`, "-w", "/repo",
      "-e", "CI=true", "-e", "COMMITLINT_BIN=commitlint", "--entrypoint", "node",
      "commitlint/commitlint:21.3.0@sha256:62fd292ea9765218ae76b2db37d61d58b97ed11f1e15bc75d5419376e051ac5a",
      "--experimental-strip-types", ".github/scripts/commits/check.mts", fixture.target, fixture.head]))
    expect(fixture.calls()).not.toContain('["bun","install"')
    expect(fixture.calls()).not.toContain("browser-plan.ts")
    expect(fixture.calls()).toContain('"--plan"')
  }))

it.effect("runs root-only checks without browser integration or affected Turbo tasks", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "root-only")
    const result = fixture.diagnostic()
    expect(result.status, result.stderr).toBe(0)
    expect(fixture.calls()).not.toContain('["bunx","turbo"')
    expect(fixture.calls()).not.toContain('["bun","run","browser"')
    expect(fixture.calls()).not.toContain('["docker"')
    expect(fixture.calls().split("\n").filter((line) => line.includes("check/run.ts"))).toEqual([
      JSON.stringify(["bun", "run", ".github/scripts/check/run.ts", checks.affected]),
    ])
    expect(fixture.calls()).not.toContain("test:ci-browser")
  }))

it.effect("rejects a missing local script without trying the retired root", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "missing-candidate-script", ".github")
    const result = fixture.diagnostic()
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain("missing candidate script .github/scripts/affected/select.ts")
    expect(fixture.calls()).not.toContain("_github/scripts/")
    expect(fixture.calls()).not.toContain("state=success")
    expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  }))

it.effect("leaves integration to the selected test-kit test", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "test-kit")
  const result = fixture.diagnostic()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.calls()).toContain(JSON.stringify(["bunx", "turbo", "run", "@easter-review-desk/test-kit#test",
    "--only", "--cache=local:w", "--summarize"]))
  expect(fixture.calls()).not.toContain("test:ci-browser")
  expect(fixture.calls()).not.toContain("check/run.ts")
  expect(fixture.report()).toContain('"coveredChecks": []')
}))

it.effect("runs standalone diagnostics without authenticating for release", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "no-install", ".github")
  const result = fixture.diagnostic()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.report()).toContain('"verdict": "success"')
  expect(fixture.calls()).not.toContain(fixture.authCall)
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.releaseProcesses()).toEqual([])
}))

it.effect("executes exactly the planned task IDs one kind at a time and reuses the verified build in every browser job", () =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, "exact")
    const result = fixture.diagnostic()
    expect(result.status, result.stderr).toBe(0)
    const calls = fixture.calls().split("\n")
    expect(calls).toContain(JSON.stringify(["bun", "run", ".github/scripts/affected/browser-plan.ts", fixture.comparison, fixture.head]))
    const browser = calls.filter(line => line.startsWith('["bun","run","browser",'))
    expect(browser).toHaveLength(groupCount + 1)
    const options = ["--update-snapshots=none", "--trace", "retain-on-failure", "--output", "/repo/browser-results/raw"]
    for (const [index, first] of suites.slice(0, groupCount).entries()) {
      const rest = suites.filter((_, n) => n > index && n % groupCount === index)
      const group = ["bun", "run", "browser", first, ...rest.map(name => `browser/${name}/`)]
      const prefix = JSON.stringify([...group, ...options, "--grep-invert"]).slice(0, -1) + ","
      expect(browser.filter(line => line.startsWith(prefix))).toHaveLength(1)
    }
    expect(browser.at(-1)).toBe(JSON.stringify(["bun", "run", "browser", "ci-browser-smoke", ...options,
      `--workers=${String(controller.browserWorkers.perJob)}`, "--reporter=list,json"]))
    const turbo = calls.filter((line) => line.includes('"--summarize"'))
    expect(turbo).toEqual([
      JSON.stringify(["bunx", "turbo", "run", "@scope/server#build", "@scope/web#build", "--only", "--cache=local:w", "--summarize"]),
      JSON.stringify(["bunx", "turbo", "run", "@scope/web#test", "--only", "--cache=local:w", "--summarize"]),
    ])
    expect(fixture.calls()).not.toContain('"--affected"')
    const report: unknown = JSON.parse(fixture.report())
    expect(report).toHaveProperty("plan.artifacts", {
      checkout: { produced: 1, materialized: 1, rejected: 0, bypassed: 0 },
      install: { produced: 1, materialized: groupCount + 2, rejected: 0, bypassed: 0 },
      image: { produced: 1, materialized: 0, rejected: 0, bypassed: 0 },
      build: { produced: 2, materialized: 2, rejected: 0, bypassed: 0 },
    })
    expect(fixture.calls().match(/\["bun","install","--frozen-lockfile"/gu)).toHaveLength(1)
    expect(fixture.calls().match(/"clone"/gu)).toHaveLength(1)
    const states = new Set(fixture.calls().split("\n").filter((line) => line.startsWith("job state "))
      .map((line) => line.split("/.jobs/")[1]))
    expect([...states].sort()).toEqual([...Array.from({ length: groupCount }, (_, index) => `browser-${String(index + 1)}`), "checkout", "gates", "headed-smoke", "install-for-gates", "plan"])
  }))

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
  }))

it.effect("reports the verified parallel workflow digest in standalone CI", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "workflow-parallel")
  const result = fixture.diagnostic()
  expect(result.status, result.stderr).toBe(0)
  const report: unknown = JSON.parse(fixture.report())
  expect(report).toMatchObject({
    head: fixture.head,
    workflowPath: ".github/workflows/ci.yml",
    workflowSha256: "6518589475f8740b28ecd7773a3d1be2792b0e1b4a3c47396141166e124914e6",
    verdict: "success",
  })
}))