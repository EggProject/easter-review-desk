import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { run, turboBin, withFixtureEffect, workspaceRoot } from "../affected/fixture.ts"
import { browserSuites } from "./suites.ts"

const planner = join(workspaceRoot, ".github/scripts/affected/browser-plan.ts")
const suiteRoot = "packages/test-kit/browser"
const all = browserSuites()

function plan(root: string, base: string, head: string) {
  return run("bun", [planner, base, head], root, { ...process.env, TURBO_BIN: turboBin })
}

const cases = [
  { path: "docs/independent.md", expected: [] },
  { path: "docs/evidence/fixture/cart.png", expected: [] },
  { path: "docs/evidence/issue-18/driver.png", expected: ["chrome-driver"] },
  { path: "packages/test-kit/ci/browser/select.test.ts", expected: [] },
  { path: "apps/mcp/src/index.ts", present: ["desk-open"], absent: ["image-pair", "chrome-driver"] },
  { path: "scripts/quality/empty.ts", expected: [] },
  { path: `${suiteRoot}/image-pair/image-pair.spec.ts`, expected: ["image-pair"] },
  { path: "packages/test-kit/goldens/image-pair/prototype.json", expected: ["image-pair"] },
  { path: "apps/server/test/reviews/intake/serve.ts", present: ["intake-observation"], absent: ["chrome-driver"] },
  { path: "docs/prototype/src/lib/sample-html.ts", expected: ["chrome-driver", "ci-browser-smoke", "html-variants"] },
  { path: "docs/prototype/src/components/app-sidebar.tsx", expected: ["app-shell"] },
  { path: "apps/web/src/nézet.tsx", present: ["app-shell", "image-pair", "batch-marking"], absent: ["chrome-driver"] },
  { path: "packages/test-kit/src/browser/extension-loader.ts", present: ["ci-browser-smoke", "chrome-driver", "extension-capture"], absent: ["image-pair"] },
  { path: "packages/test-kit/fixtures/prototype/snapshot.json", present: ["image-pair", "batch-results"], absent: ["chrome-driver"] },
  { path: "packages/contract/src/domain/mark.ts", present: ["app-shell", "extension-capture", "image-crops", "intake-observation", "lifecycle-observation", "media-http"], absent: ["chrome-driver"] },
  { path: "packages/mark-engine/src/index.ts", present: ["app-shell", "extension-capture"], absent: ["chrome-driver"] },
  { path: "docs/extension/product/entrypoints/background.ts", present: ["extension-capture"], absent: ["image-pair"] },
  { path: "packages/test-kit/playwright.config.ts", expected: all },
  { path: "scripts/browser/index.ts", expected: all },
  { path: ".github/workflows/ci.yml", expected: all },
]

function suites(output: string): string[] {
  return Array.from(output.matchAll(/"suites":"([^"]+)"/g)).flatMap((match) => match[1]?.split(" ") ?? []).sort()
}

it.effect.each(cases)("selects the browser consumers of $path", ({ path, expected, present, absent }) =>
  withFixtureEffect((fixture) => {
    fixture.write(path, "changed\n")
    const head = fixture.commit("fixture change")
    const result = plan(fixture.root, fixture.head, head)
    expect(result.status, result.stderr).toBe(0)
    const selected = suites(result.stdout)
    if (expected !== undefined) expect(selected).toEqual(expected)
    if (present !== undefined) expect(selected).toEqual(expect.arrayContaining(present))
    for (const suite of absent ?? []) expect(selected).not.toContain(suite)
    expect(new Set(selected).size).toBe(selected.length)
    expect(result.stdout.match(/"id":/g)?.length ?? 0).toBe(Math.min(16, selected.length))
    expect(plan(fixture.root, fixture.head, head).stdout).toBe(result.stdout)
  }))

it.effect("selects the five browser suites affected by the review query changes", () =>
  withFixtureEffect((fixture) => {
    for (const path of [
      "apps/server/src/queries/decision-detail.ts",
      "apps/server/src/queries/review-content.ts",
      "apps/server/src/reviews/marks/rounds.ts",
      "apps/server/src/reviews/marks/rows.ts",
      "packages/contract/openapi.json",
      "packages/contract/src/http/reviews/requests.ts",
      ...["batch-marking/fixture.ts", "batch-results/fixture.ts", "batch-storage/app.js", "frame-messages/serve.ts",
        "html-mark-capture/bundles.ts", "html-variants/serve.ts", "image-marks/fixture-source.ts",
        "image-pair/fixture-source.ts", "image-variants/fixture-source.ts", "mark-storage/app.js",
        "video-marks/fixture-source.ts"].map((file) => `${suiteRoot}/${file}`),
    ]) fixture.write(path, "changed\n")
    const result = plan(fixture.root, fixture.head, fixture.commit("review query changes"))
    expect(result.status, result.stderr).toBe(0)
    expect(suites(result.stdout)).toEqual(expect.arrayContaining([
      "batch-marking", "html-variants", "image-marks", "image-variants", "batch-results",
    ]))
  }))

it.effect("fails closed when the comparison base is absent", () =>
  withFixtureEffect((fixture) => {
    const result = plan(fixture.root, "0".repeat(40), fixture.head)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("is not present")
    expect(result.stdout).toBe("")
  }))

it.effect("uses the merge base and keeps both paths of a rename", () =>
  withFixtureEffect((fixture) => {
    const source = `${suiteRoot}/image-pair/image-pair.spec.ts`
    fixture.write(source, "test\n")
    const fork = fixture.commit("suite at fork")
    fixture.write("docs/prototype/src/lib/sample-html.ts", "base only\n")
    const base = fixture.commit("base advanced")
    fixture.git("checkout", "--detach", fork)
    fixture.git("mv", source, "README.md")
    const result = plan(fixture.root, base, fixture.commit("moved source"))
    expect(result.status, result.stderr).toBe(0)
    expect(suites(result.stdout)).toEqual(["image-pair"])
  }))

it.effect("includes the build prerequisites from the selected Chrome app task", () =>
  withFixtureEffect((fixture) => {
    fixture.write(`${suiteRoot}/chrome-app-launch/launch.spec.ts`, "change\n")
    const result = plan(fixture.root, fixture.head, fixture.commit("app launch change"))
    expect(result.status, result.stderr).toBe(0)
    expect(suites(result.stdout)).toEqual(["chrome-app-launch"])
    expect(result.stdout).toContain('"prerequisites":"@easter-review-desk-mcp/extension#build @easter-review-desk-mcp/web#build"')
  }))
