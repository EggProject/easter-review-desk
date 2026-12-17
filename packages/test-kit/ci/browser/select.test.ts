import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { run, select, turboBin, withFixtureEffect, workspaceRoot } from "../affected/fixture.ts"
import { browserSuites } from "./suites.ts"

const planner = join(workspaceRoot, "_github/scripts/affected/browser-plan.ts")
const suiteRoot = "packages/test-kit/browser"
const media = "packages/test-kit/fixtures/prototype/media"
const all = browserSuites()

function plan(root: string, base: string, head: string) {
  return run("bun", [planner, base, head], root, { ...process.env, TURBO_BIN: turboBin })
}

const cases = [
  { path: "docs/independent.md", expected: [] },
  { path: "docs/evidence/fixture/cart.png", expected: [] },
  { path: "docs/evidence/issue-18/driver.png", expected: ["chrome-driver"] },
  { path: "docs/evidence/issue-81/ci-browser-smoke.png", expected: ["ci-browser-smoke"] },
  { path: "packages/test-kit/ci/browser/select.test.ts", expected: [] },
  { path: "apps/mcp/src/index.ts", expected: [] },
  { path: "scripts/quality/empty.ts", expected: [] },
  { path: `${suiteRoot}/image-pair/image-pair.spec.ts`, expected: ["image-pair"] },
  { path: "packages/test-kit/goldens/image-pair/prototype.json", expected: ["image-pair"] },
  { path: "apps/server/test/reviews/intake/serve.ts", expected: ["decision-panel", "intake-observation"] },
  { path: "docs/prototype/src/lib/sample-html.ts", expected: [
    "chrome-driver", "ci-browser-smoke", "html-capture-errors", "html-mark-capture", "html-variants",
  ] },
  { path: "docs/prototype/src/components/app-sidebar.tsx", expected: ["app-shell"] },
  { path: "apps/web/components.json", expected: ["app-shell"] },
  { path: "docs/prototype/src/components/ui/button.tsx", expected: ["app-shell"] },
  { path: "docs/prototype/src/components/ui/checkbox.tsx", expected: [] },
  { path: "apps/web/src/screens/review-image.tsx", expected: [
    "app-routes", "app-shell", "assembled-mcp", "chrome-app-launch", "desk-open", "image-pair", "inbox", "live-page-submit",
    "redirect-confirmation", "review-changes", "review-send", "server-mark-reload", "server-restart", "session-announcement",
    "text-diff", "window-open",
  ] },
  { path: "packages/test-kit/src/browser/extension-loader.ts", expected: [
    "chrome-driver", "ci-browser-smoke", "extension-capture", "html-anchor", "html-capture-errors",
    "html-mark-capture", "live-page-marks", "live-page-submit",
  ] },
  { path: "packages/test-kit/fixtures/prototype/snapshot.json", expected: [
    "app-shell", "batch-editor", "batch-results", "chrome-app-launch", "html-capture-errors",
    "html-mark-capture", "html-variants", "html-viewer", "image-pair", "image-variants", "review-frame",
    "server-restart", "text-diff", "video-marks",
  ] },
  { path: "packages/contract/src/domain/mark.ts", expected: [
    "app-routes", "app-shell", "arrival-notification", "arrival-report", "assembled-mcp", "batch-editor", "batch-marking",
    "batch-results", "batch-storage", "chrome-app-launch", "command-palette", "decision-history",
    "decision-panel", "desk-open", "extension-capture", "frame-messages", "html-anchor",
    "html-capture-errors", "html-mark-capture", "html-serving", "html-variants", "html-viewer",
    "image-marks", "image-pair", "image-variants", "inbox", "intake-observation",
    "lifecycle-observation", "live-page-marks", "live-page-submit", "live-state", "mark-storage",
    "query-observation", "redirect-confirmation", "review-changes", "review-frame", "review-send", "server-mark-reload",
    "server-restart", "session-announcement", "sse-reconnect", "submission-storage", "submission-tools", "submissions",
    "text-diff", "video-marks", "window-open",
  ] },
  { path: "packages/mark-engine/src/index.ts", expected: [] },
  { path: "docs/extension/product/entrypoints/background.ts", expected: [
    "assembled-mcp", "chrome-app-launch", "desk-open", "extension-capture", "html-capture-errors", "html-mark-capture",
    "live-page-marks", "live-page-submit", "review-send", "server-restart", "window-open",
  ] },
  { path: "apps/mcp/src/session/register.ts", expected: ["assembled-mcp", "session-announcement"] },
  { path: "packages/test-kit/src/stdio/bundle-feature.ts", expected: ["session-announcement"] },
  { path: "packages/test-kit/src/stdio/wire-process.ts", expected: ["assembled-mcp", "desk-open", "review-changes", "review-send", "server-restart", "session-announcement", "submission-tools"] },
  { path: "apps/server/test/reviews/batch/store.ts", expected: [
    "app-routes", "arrival-notification", "arrival-report", "batch-marking", "batch-results",
    "batch-storage", "decision-history", "desk-open", "html-capture-errors", "html-mark-capture",
    "live-state", "query-observation", "redirect-confirmation", "review-changes", "review-send", "server-mark-reload",
    "sse-reconnect", "text-diff", "window-open",
  ] },
  { path: "apps/server/test/reviews/intake/assets.ts", expected: [
    "app-routes", "assembled-mcp", "batch-marking", "decision-history", "decision-panel", "desk-open", "frame-messages",
    "html-capture-errors", "html-mark-capture", "html-serving", "html-variants", "html-viewer",
    "redirect-confirmation", "review-changes", "review-send", "server-mark-reload", "server-restart", "text-diff", "window-open",
  ] },
  { path: "apps/server/test/queries/seed.ts", expected: ["decision-history", "query-observation"] },
  { path: "apps/server/test/storage/fixtures.ts", expected: ["media-http"] },
  { path: "apps/server/test/app-routes/serve.ts", expected: [
    "app-routes", "desk-open", "redirect-confirmation", "review-send", "server-mark-reload", "text-diff", "window-open",
  ] },
  { path: "apps/server/test/submissions/cart.ts", expected: [
    "live-page-submit", "session-announcement", "submission-storage", "submission-tools", "submissions",
  ] },
  ...[15, 16].map((number) => ({
    path: `${media}/picture-${String(number)}.svg`, expected: ["app-shell", "chrome-app-launch", "image-pair", "server-restart"],
  })),
  ...[24, 25, 26].map((number) => ({
    path: `${media}/picture-${String(number)}.svg`, expected: ["app-shell", "batch-marking", "batch-results", "chrome-app-launch", "server-restart"],
  })),
  { path: `${media}/picture-27.svg`, expected: ["app-shell", "batch-results", "chrome-app-launch", "server-restart"] },
  { path: `${media}/picture-28.svg`, expected: ["batch-editor", "batch-results", "server-restart"] },
  { path: `${media}/recording.mp4`, expected: ["app-routes", "server-mark-reload", "server-restart", "video-marks"] },
  { path: `${media}/picture-55.png`, expected: [
    "live-page-submit", "session-announcement", "submission-storage", "submission-tools", "submissions",
  ] },
  { path: "apps/server/src/runtime/request-trust.ts", expected: ["assembled-mcp", "live-page-submit", "server-restart"] },
  { path: "apps/server/test/events/arrival.test.ts", expected: [] },
  { path: "apps/web/src/lib/mark-view.test.ts", expected: [] },
  { path: "docs/extension/product/test/live/submit/desk-url.test.ts", expected: [] },
  { path: "packages/test-kit/playwright.config.ts", expected: all },
  { path: "scripts/browser/index.ts", expected: all },
  { path: "_github/workflows/ci.yml", expected: all },
]

function suites(output: string): string[] {
  return Array.from(output.matchAll(/"suites":"([^"]+)"/g)).flatMap((match) => match[1]?.split(" ") ?? []).sort()
}

it.effect.each(cases)("selects the browser consumers of $path", ({ path, expected }) =>
  withFixtureEffect((fixture) => {
    fixture.write(path, "changed\n")
    const head = fixture.commit("fixture change")
    const result = plan(fixture.root, fixture.head, head)
    expect(result.status, result.stderr).toBe(0)
    const selected = suites(result.stdout)
    expect(selected).toEqual(expected)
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
    expect(suites(result.stdout)).toEqual([
      "app-routes", "app-shell", "arrival-notification", "arrival-report", "assembled-mcp", "batch-editor",
      "batch-marking", "batch-results", "batch-storage", "chrome-app-launch", "command-palette",
      "decision-history", "decision-panel", "desk-open", "frame-messages", "html-capture-errors",
      "html-mark-capture", "html-serving", "html-variants", "html-viewer", "image-marks", "image-pair",
      "image-variants", "inbox", "intake-observation", "lifecycle-observation", "live-page-submit",
      "live-state", "mark-storage", "query-observation", "redirect-confirmation", "review-changes",
      "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement", "sse-reconnect",
      "submission-storage", "submission-tools", "submissions", "text-diff", "video-marks", "window-open",
    ])
  }))

it.effect("installs dependencies and plans browsers for an isolated non-ASCII path", () =>
  withFixtureEffect((fixture) => {
    fixture.write(`${suiteRoot}/image-pair/nézet.spec.ts`, "change")
    const head = fixture.commit("change a non-ASCII path")
    const preplan = select(fixture.root, ["--plan", fixture.head, head])
    expect(preplan.status, preplan.stderr).toBe(0)
    expect(preplan.stdout).toBe("install true\n")
    const result = plan(fixture.root, fixture.head, head)
    expect(result.status, result.stderr).toBe(0)
    expect(suites(result.stdout)).toEqual(["image-pair"])
  }))

it.effect("fails closed when the comparison base is invalid or absent", () =>
  withFixtureEffect((fixture) => {
    const invalid = plan(fixture.root, "--help", fixture.head)
    expect(invalid.status).toBe(2)
    expect(invalid.stderr).toBe("usage: browser-plan.ts <base> <head>\n")
    expect(invalid.stdout).toBe("")
    const result = plan(fixture.root, "0".repeat(40), fixture.head)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("is not present")
    expect(result.stdout).toBe("")
  }))

it.effect("uses the merge base and keeps both paths of a rename", () =>
  withFixtureEffect((fixture) => {
    const source = `${suiteRoot}/image-pair/image-pair.spec.ts`
    fixture.write(source, "test\n")
    fixture.write(`${suiteRoot}/video-marks/.keep`, "")
    const fork = fixture.commit("suite at fork")
    fixture.write("docs/prototype/src/lib/sample-html.ts", "base only\n")
    const base = fixture.commit("base advanced")
    fixture.git("checkout", "--detach", fork)
    const destination = `${suiteRoot}/video-marks/video-marks.spec.ts`
    fixture.git("mv", source, destination)
    const result = plan(fixture.root, base, fixture.commit("moved source"))
    expect(result.status, result.stderr).toBe(0)
    expect(suites(result.stdout)).toEqual(["image-pair", "video-marks"])
  }))

it.effect("includes the build prerequisites from the selected Chrome app task", () =>
  withFixtureEffect((fixture) => {
    fixture.write(`${suiteRoot}/chrome-app-launch/launch.spec.ts`, "change\n")
    const result = plan(fixture.root, fixture.head, fixture.commit("app launch change"))
    expect(result.status, result.stderr).toBe(0)
    expect(suites(result.stdout)).toEqual(["chrome-app-launch"])
    expect(result.stdout).toContain('"prerequisites":"@easter-review-desk-mcp/extension#build @easter-review-desk-mcp/web#build"')
  }))
