import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { planner as policy } from "../../../../.github/scripts/config.ts"
import { turboConfig } from "../../../../.github/scripts/affected/turbo-inputs.ts"
import { browserPlan, browserReasons, taskPrefix } from "../../../../.github/scripts/affected/browser-plan.ts"
import { changedFiles } from "../../../../.github/scripts/affected/git-range.mts"
import { affectedTasks, taskGraph } from "../../../../.github/scripts/affected/turbo-tasks.ts"
import { affected, graph } from "@easter-review-desk/browser-inputs/mock-tasks"
import { run, select, turboBin, withFixtureEffect, workspaceRoot } from "@easter-review-desk/planner-tests/fixture"
import { browserSuites } from "@easter-review-desk/browser-inputs/suites"

const planner = join(workspaceRoot, ".github/scripts/affected/browser-plan.ts")
const suiteRoot = "packages/test-kit/browser"
const media = "packages/test-kit/fixtures/prototype/media"
const all = browserSuites()

vi.mock(import("../../../../.github/scripts/affected/turbo-tasks.ts"))
vi.mock(import("../../../../.github/scripts/affected/git-range.mts"), async (original) => ({
  ...await original(),
  validateRange: vi.fn(),
}))

function plan(paths: readonly string[]) {
  vi.mocked(affectedTasks).mockImplementation((_root, _base, _head, names, only) => affected(names, paths, only))
  vi.mocked(taskGraph).mockImplementation((_root, names) =>
    graph(names).map(({ taskId, dependencies }) => ({
      taskId, dependencies: dependencies.filter((id) => id !== "^build"),
    })))
  return browserPlan(workspaceRoot, "base", "head")
}

const styled = all.filter(suite => ![
  "arrival-report", "batch-storage", "chrome-driver", "ci-browser-smoke", "html-anchor", "html-serving",
  "image-crops", "intake-observation", "lifecycle-observation", "mark-storage", "media-http", "query-observation", "sse-reconnect",
].includes(suite))
const reviewRequests = "packages/http-contract/src/http/reviews/requests.ts"
const reviewRequestConsumers = [
  "app-routes", "app-shell", "arrival-notification", "arrival-report", "assembled-mcp", "auth-flows", "batch-editor",
  "batch-marking", "batch-results", "batch-storage", "command-palette",
  "decision-history", "decision-panel", "docker-deploy", "extension-flows", "frame-messages", "html-capture-errors",
  "html-mark-capture", "html-serving", "html-variants", "html-viewer", "i18n-screens", "image-crops", "image-marks", "image-pair",
  "image-variants", "inbox", "intake-observation", "lifecycle-observation", "live-page-marks", "live-page-submit",
  "live-state", "mark-storage", "media-http", "query-observation", "review-changes",
  "review-flows", "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement", "sse-reconnect",
  "submission-storage", "submission-tools", "submissions", "text-diff", "theme-screens", "video-marks",
]
const cases = [
  { path: "apps/web/src/components/ui/button.tsx", expected: styled.filter(suite => suite !== "submission-storage") },
  ...["packages/theme-styles/src/base.css", "packages/theme-styles/src/themes/eggproject/mapping.css", "packages/translation-catalogues/src/locales/hu/common.json",
    "packages/translations/src/translations.ts", "packages/i18n/src/react.ts"]
    .map(path => ({ path, expected: styled })),
  { path: "packages/test-fixtures/config/extension-flows.json", expected: ["extension-flows", "i18n-screens", "theme-screens"] },
  { path: "apps/web/src/screens/review.tsx", expected: [
    "app-routes", "app-shell", "assembled-mcp", "auth-flows", "docker-deploy", "extension-flows", "i18n-screens",
    "inbox", "live-page-marks", "live-page-submit", "review-flows", "review-send", "server-mark-reload",
    "server-restart", "session-announcement", "submissions", "text-diff", "theme-screens",
  ] },
  { path: "packages/test-kit/goldens/app-shell/sources.json", expected: ["app-shell"] },
  { path: `${suiteRoot}/app-routes/bundle.ts`, expected: ["app-routes", "extension-flows", "i18n-screens", "review-flows", "review-send", "server-mark-reload", "text-diff", "theme-screens"] },
  { path: `${suiteRoot}/inbox/bundle.ts`, expected: [
    "app-routes", "extension-flows", "i18n-screens", "inbox", "review-flows", "review-send", "server-mark-reload", "session-announcement", "text-diff", "theme-screens",
  ] },
  ...["chrome-driver", "extension-capture"].flatMap((suite) => [
    { path: `${suiteRoot}/${suite}/config.ts`, expected: [suite] },
    { path: `packages/test-kit/config/${suite}.json`, expected: [suite] },
  ]),
  ...["auth-flows", "extension-flows", "i18n-screens", "review-flows", "theme-screens"].map((suite) => ({
    path: `${suiteRoot}/${suite}/local.spec.ts`, expected: [suite],
  })),
  { path: "docs/evidence/issue-83/shell-navigation/result/varakozok.png", expected: [] },
  { path: "openspec/changes/modernize-review-desk/package-inventory.jsonl", expected: [] },
  { path: "packages/test-kit/goldens/extension-flows/bovitmeny-elo-oldal.png", expected: ["extension-flows"] },
  { path: "packages/test-kit/goldens/extension-flows/bovitmeny-jeloles-kep.png", expected: ["extension-flows", "html-capture-errors", "html-mark-capture"] },
  { path: "docs/independent.md", expected: [] },
  { path: "docs/evidence/fixture/cart.png", expected: [] },
  { path: "docs/evidence/issue-18/driver.png", expected: ["chrome-driver"] },
  { path: "docs/evidence/issue-81/ci-browser-smoke.png", expected: ["ci-browser-smoke"] },
  { path: "packages/test-kit/ci/browser/select.test.ts", expected: [] },
  { path: "packages/hyper-transport/src/mcp/index.ts", expected: [] },
  { path: "packages/hyper-transport/src/mcp/registration/register.ts", expected: ["app-routes", "assembled-mcp", "auth-flows", "docker-deploy", "extension-flows", "i18n-screens", "live-page-submit", "server-restart", "submissions", "theme-screens"] },
  { path: "packages/hyper-transport/src/mcp/tasks/receiver.ts", expected: ["app-routes", "assembled-mcp", "auth-flows", "docker-deploy", "extension-flows", "i18n-screens", "live-page-submit", "server-restart", "submissions", "theme-screens"] },
  { path: "packages/test-kit/fixtures/assembled-mcp/pair.json", expected: ["assembled-mcp"] },
  { path: "packages/test-kit/goldens/assembled-mcp/decision.json", expected: ["assembled-mcp"] },
  { path: "docs/evidence/issue-78/assembled-mcp/assembled-mcp-decision.png", expected: [] },
  { path: "scripts/quality/empty.ts", expected: [] },
  { path: `${suiteRoot}/image-pair/image-pair.spec.ts`, expected: ["image-pair"] },
  { path: "packages/test-kit/goldens/image-pair/prototype.json", expected: ["image-pair"] },
  { path: "apps/server/test/reviews/intake/browser.ts", expected: ["decision-panel", "intake-observation"] },
  { path: "packages/test-kit/fixtures/cart-bundle.ts", expected: [
    "chrome-driver", "ci-browser-smoke", "extension-flows", "html-capture-errors", "html-mark-capture", "html-variants",
  ] },
  { path: "apps/web/components.json", expected: ["app-shell"] },
  { path: "apps/web/src/components/ui/spinner.tsx", expected: [
    "app-shell", "auth-flows", "docker-deploy", "extension-capture", "extension-flows", "html-capture-errors",
    "html-mark-capture", "i18n-screens", "live-page-marks", "live-page-submit", "theme-screens",
  ] },
  { path: "apps/web/src/components/ui/checkbox.tsx", expected: ["app-shell", "i18n-screens", "theme-screens"] },
  { path: "apps/web/src/screens/review-image.tsx", expected: [
    "app-routes", "app-shell", "assembled-mcp", "auth-flows", "docker-deploy", "extension-flows", "i18n-screens", "image-pair", "inbox", "live-page-marks", "live-page-submit",
    "review-changes", "review-flows", "review-send", "server-mark-reload", "server-restart", "session-announcement",
    "submissions", "text-diff", "theme-screens",
  ] },
  { path: "packages/browser-harness/src/browser/extension-loader.ts", expected: [
    "auth-flows", "chrome-driver", "ci-browser-smoke", "docker-deploy", "extension-capture", "extension-flows", "html-anchor", "html-capture-errors",
    "html-mark-capture", "i18n-screens", "live-page-marks", "live-page-submit", "theme-screens",
  ] },
  { path: "packages/test-kit/fixtures/prototype/snapshot.json", expected: [
    "app-shell", "batch-editor", "batch-results", "chrome-driver", "ci-browser-smoke", "extension-flows",
    "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer", "i18n-screens", "image-pair",
    "image-variants", "review-flows", "review-frame", "server-restart", "text-diff", "theme-screens", "video-marks",
  ] },
  { path: reviewRequests, expected: reviewRequestConsumers },
  { path: "packages/domain-schemas/src/domain/mark.ts", expected: [
    "app-routes", "app-shell", "arrival-notification", "arrival-report", "assembled-mcp", "auth-flows", "batch-editor", "batch-marking",
    "batch-results", "batch-storage", "command-palette", "decision-history",
    "decision-panel", "docker-deploy", "extension-capture", "extension-flows", "frame-messages", "html-anchor",
    "html-capture-errors", "html-mark-capture", "html-serving", "html-variants", "html-viewer",
    "i18n-screens", "image-crops", "image-marks", "image-pair", "image-variants", "inbox", "intake-observation",
    "lifecycle-observation", "live-page-marks", "live-page-submit", "live-state", "mark-storage", "media-http",
    "query-observation", "review-changes", "review-flows", "review-frame", "review-send", "server-mark-reload",
    "server-restart", "session-announcement", "sse-reconnect", "submission-storage", "submission-tools", "submissions",
    "text-diff", "theme-screens", "video-marks",
  ] },
  { path: "packages/mark-engine/src/index.ts", expected: [] },
  ...["deployment-settings", "image-build", "upgrade-checks"].flatMap(name => [
    { path: `packages/${name}/package.json`, expected: ["docker-deploy"] },
    { path: `packages/${name}/src/${name}.ts`, expected: [] },
  ]),
  ...["packages/theme-registry/config.json", "packages/theme-registry/src/config.ts", "packages/browser-harness/src/browser/theme.ts",
    "packages/browser-harness/src/browser/pinned-theme.ts"].map((path) => ({ path, expected: [
    "app-routes", "app-shell", "arrival-notification", "assembled-mcp", "auth-flows", "batch-editor", "batch-marking",
    "batch-results", "command-palette", "decision-history", "decision-panel", "docker-deploy",
    ...(path.startsWith("packages/theme-registry/") ? ["extension-capture"] : []), "extension-flows", "frame-messages",
    "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer", "i18n-screens", "image-marks", "image-pair",
    "image-variants", "inbox", "live-page-marks", "live-page-submit", "live-state",
    "review-changes", "review-flows", "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement",
    "submission-storage", "submission-tools", "submissions", "text-diff", "theme-screens", "video-marks",
  ] })),
  { path: "apps/extension/src/entrypoints/background.ts", expected: [
    "auth-flows", "docker-deploy", "extension-capture", "extension-flows", "html-capture-errors", "html-mark-capture",
    "i18n-screens", "live-page-marks", "live-page-submit", "theme-screens",
  ] },
  { path: "packages/hyper-transport/src/mcp/session/register.ts", expected: ["app-routes", "assembled-mcp", "auth-flows", "docker-deploy", "extension-flows", "i18n-screens", "live-page-submit", "review-send", "server-restart", "submissions", "theme-screens"] },
  { path: "apps/server/test/reviews/batch/store.ts", expected: [
    "app-routes", "arrival-notification", "arrival-report", "batch-marking", "batch-results",
    "batch-storage", "decision-history", "extension-flows", "html-capture-errors", "html-mark-capture", "html-variants",
    "i18n-screens", "live-state", "query-observation", "review-changes", "review-flows", "review-send", "server-mark-reload",
    "sse-reconnect", "text-diff", "theme-screens",
  ] },
  { path: "packages/test-fixtures/src/server/reviews/intake/assets.ts", expected: [
    "app-routes", "assembled-mcp", "auth-flows", "batch-marking", "batch-results", "decision-history", "decision-panel", "docker-deploy", "extension-flows", "frame-messages",
    "html-serving", "html-variants", "html-viewer", "i18n-screens", "review-changes",
    "review-flows", "review-send", "server-mark-reload", "server-restart", "text-diff", "theme-screens",
  ] },
  { path: "apps/web/src/components/app-header.tsx", expected: [
    "app-routes", "app-shell", "arrival-notification", "assembled-mcp", "auth-flows", "batch-editor", "batch-marking", "batch-results",
    "command-palette", "decision-history", "decision-panel", "docker-deploy", "extension-flows", "frame-messages",
    "html-variants", "html-viewer", "i18n-screens", "inbox", "live-page-marks", "live-page-submit",
    "review-changes", "review-flows", "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement",
    "submission-tools", "submissions", "text-diff", "theme-screens",
  ] },
  ...["app-sidebar", "nav-main"].map((name) => ({ path: `apps/web/src/components/${name}.tsx`, expected: [
    "app-routes", "app-shell", "arrival-notification", "assembled-mcp", "auth-flows", "batch-editor", "batch-results",
    "command-palette", "decision-history", "decision-panel", "docker-deploy", "extension-flows", "frame-messages",
    "html-variants", "html-viewer", "i18n-screens", "inbox", "live-page-marks", "live-page-submit",
    "review-changes", "review-flows", "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement",
    "submission-tools", "submissions", "text-diff", "theme-screens",
  ] })),
  { path: `${suiteRoot}/html-viewer/fixture-source.ts`, expected: ["frame-messages", "html-variants", "html-viewer"] },
  { path: `${suiteRoot}/html-viewer/serve.ts`, expected: ["html-variants", "html-viewer"] },
  { path: `${suiteRoot}/html-viewer/project.ts`, expected: [
    "extension-flows", "frame-messages", "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer",
  ] },
  { path: `${suiteRoot}/html-viewer/assets.ts`, expected: [
    "extension-flows", "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer",
  ] },
  { path: `${suiteRoot}/html-mark-capture/fixture-app.ts`, expected: ["extension-flows", "html-capture-errors", "html-mark-capture", "html-variants"] },
  { path: "apps/web/src/components/theme-provider.tsx", expected: [
    "app-routes", "app-shell", "arrival-notification", "assembled-mcp", "auth-flows", "batch-editor", "batch-marking", "batch-results",
    "command-palette", "decision-history", "decision-panel", "docker-deploy", "extension-flows", "frame-messages",
    "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer", "i18n-screens", "image-marks", "image-pair",
    "image-variants", "inbox", "live-page-marks", "live-page-submit", "review-changes",
    "review-flows", "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement", "submission-tools",
    "submissions", "text-diff", "theme-screens", "video-marks",
  ] },
  { path: "apps/web/src/components/app-providers.tsx", expected: [
    "app-routes", "app-shell", "assembled-mcp", "auth-flows", "batch-marking", "batch-results", "command-palette",
    "decision-history", "decision-panel", "docker-deploy", "extension-flows", "html-capture-errors", "html-mark-capture", "html-variants", "i18n-screens", "inbox",
    "live-page-marks", "live-page-submit", "review-changes", "review-flows", "review-send",
    "server-mark-reload", "server-restart", "session-announcement", "submission-tools", "submissions", "text-diff", "theme-screens",
  ] },
  { path: "apps/web/src/screens/review-html.tsx", expected: [
    "app-routes", "app-shell", "assembled-mcp", "auth-flows", "docker-deploy", "extension-flows", "frame-messages",
    "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer", "i18n-screens", "inbox",
    "live-page-marks", "live-page-submit", "review-flows", "review-send", "server-mark-reload",
    "server-restart", "session-announcement", "submissions", "text-diff", "theme-screens",
  ] },
  { path: "apps/server/test/queries/seed.ts", expected: ["decision-history", "query-observation"] },
  { path: "apps/server/test/storage/fixtures.ts", expected: ["media-http"] },
  { path: "apps/server/test/app-routes/browser.ts", expected: [
    "app-routes", "extension-flows", "i18n-screens", "review-flows", "review-send", "server-mark-reload", "text-diff", "theme-screens",
  ] },
  { path: "apps/server/test/submissions/cart.ts", expected: [
    "app-routes", "auth-flows", "extension-flows", "i18n-screens", "live-page-submit", "session-announcement", "submission-storage", "submission-tools", "submissions", "theme-screens",
  ] },
  ...[15, 16].map((number) => ({
    path: `${media}/picture-${String(number)}.svg`, expected: ["app-shell", "extension-flows", "i18n-screens", "image-pair", "review-flows", "server-restart", "theme-screens"],
  })),
  ...[24, 25, 26].map((number) => ({
    path: `${media}/picture-${String(number)}.svg`, expected: ["app-shell", "batch-marking", "batch-results", "extension-flows", "i18n-screens", "review-flows", "server-restart", "theme-screens"],
  })),
  { path: `${media}/picture-27.svg`, expected: ["app-shell", "batch-results", "extension-flows", "i18n-screens", "review-flows", "server-restart", "theme-screens"] },
  { path: `${media}/picture-28.svg`, expected: ["batch-editor", "batch-results", "extension-flows", "i18n-screens", "review-flows", "server-restart", "theme-screens"] },
  { path: `${media}/recording.mp4`, expected: ["app-routes", "extension-flows", "i18n-screens", "media-http", "review-flows", "server-mark-reload", "server-restart", "theme-screens", "video-marks"] },
  { path: `${media}/picture-55.png`, expected: [
    "app-routes", "auth-flows", "extension-flows", "i18n-screens", "live-page-submit", "session-announcement", "submission-storage", "submission-tools", "submissions", "theme-screens",
  ] },
  { path: "apps/server/test/runtime/prebuild.ts", expected: ["assembled-mcp", "server-restart", "session-announcement"] },
  { path: "packages/hyper-transport/src/runtime/request-trust.ts", expected: [
    "app-routes", "arrival-notification", "arrival-report", "assembled-mcp", "auth-flows",
    "batch-marking", "batch-results", "batch-storage", "decision-history", "decision-panel",
    "docker-deploy", "extension-flows", "frame-messages", "html-capture-errors", "html-mark-capture",
    "html-serving", "html-variants", "html-viewer", "i18n-screens", "image-crops",
    "image-marks", "image-pair", "image-variants", "intake-observation", "lifecycle-observation",
    "live-page-submit", "live-state", "mark-storage", "media-http", "query-observation",
    "review-changes", "review-flows", "review-send", "server-mark-reload", "server-restart",
    "session-announcement", "sse-reconnect", "submission-storage", "submission-tools", "submissions",
    "text-diff", "theme-screens", "video-marks",
  ] },
  { path: "apps/server/test/events/arrival.test.ts", expected: [] },
  { path: "apps/web/src/lib/mark-view.test.ts", expected: [] },
  { path: "apps/extension/test/live/submit/desk-url.test.ts", expected: [] },
  { path: "packages/test-kit/playwright.config.ts", expected: all },
  { path: "scripts/browser/index.ts", expected: all },
  { path: ".github/workflows/ci.yml", expected: all },
]

function suites(plan: ReturnType<typeof browserPlan>): string[] {
  return plan.include.flatMap((group) => group.suites.split(" ")).sort()
}

it.effect.each(cases)("selects the browser consumers of $path", ({ path, expected }) =>
  Effect.sync(() => {
    const result = plan([path])
    const selected = suites(result)
    expect(selected).toEqual(expected)
    expect(new Set(selected).size).toBe(selected.length)
    const ids = Array.from({ length: Math.min(policy.maxBrowserGroups, selected.length) }, (_, index) => index + 1)
    expect(result.include.map((group) => group.id)).toEqual(ids)
    expect(JSON.stringify(plan([path]))).toBe(JSON.stringify(result))
  }))

it.effect("accounts for every migration and save reader, including persistence after restart", () =>
  Effect.sync(() => {
    const paths = ["packages/storage/src/storage/migrations/review.ts", "packages/review-operations/src/reviews/intake/save.ts"]
    const unrelated = ["app-shell", "batch-editor", "chrome-driver", "ci-browser-smoke", "command-palette",
      "extension-capture", "html-anchor", "inbox", "live-page-marks", "review-frame"]
    const readers = all.filter(suite => !unrelated.includes(suite))
    expect(suites(plan(paths))).toEqual(readers.filter(suite => suite !== "image-crops"))
    const combined = [...paths, "apps/server/config.json"]
    const selected = suites(plan(combined))
    expect(selected).toEqual(readers)
    const current = turboConfig(workspaceRoot)
    for (const suite of selected) {
      expect(browserReasons(taskPrefix + suite, [...combined, "README.md"], current)).toEqual(
        combined.filter(path => affected([taskPrefix + suite], [path], true).length).sort())
    }
  }))

it.effect("keeps historical paths and graph-only reasons for the owning browser task", () =>
  Effect.sync(() => {
    const owner = taskPrefix + "inbox"
    const current = { tasks: { [owner]: { inputs: ["src/new.ts"] } } }
    const prior = { tasks: { [owner]: { inputs: ["$TURBO_ROOT$/old.ts"] } } }
    const path = "packages/test-kit/src/new.ts"
    expect(browserReasons(owner, [path, "old.ts", "README.md"], current, prior)).toEqual(["old.ts", path])
    expect(browserReasons(owner, ["turbo.json"], current)).toEqual(["turbo.json"])
    expect(browserReasons(owner, ["bun.lock"], current)).toEqual(["bun.lock"])
    expect(() => browserReasons(owner, ["README.md"], current)).toThrow("Missing browser input for " + owner)
  }))

it.effect("selects the browser suites affected by the review query changes", () =>
  Effect.sync(() => {
    const result = plan([
      "packages/review-operations/src/queries/decision-detail.ts",
      "packages/review-operations/src/queries/review-content.ts",
      "packages/review-operations/src/reviews/marks/rounds.ts",
      "packages/review-operations/src/reviews/marks/rows.ts",
      "packages/contract/openapi.json",
      reviewRequests,
      ...["batch-marking/fixture.ts", "batch-results/fixture.ts", "batch-storage/app.js", "frame-messages/serve.ts",
        "html-mark-capture/bundles.ts", "html-variants/serve.ts", "image-marks/fixture-source.ts",
        "image-pair/fixture-source.ts", "image-variants/fixture-source.ts", "mark-storage/app.js",
        "video-marks/fixture-source.ts"].map((file) => `${suiteRoot}/${file}`),
    ])
    expect(suites(result)).toEqual(reviewRequestConsumers)
  }))

it.effect("installs dependencies and plans browsers for an isolated non-ASCII path", () =>
  withFixtureEffect((fixture) => {
    const path = `${suiteRoot}/image-pair/nézet.spec.ts`
    fixture.write(path, "change")
    const head = fixture.commit("change a non-ASCII path")
    const preplan = select(fixture.root, ["--plan", fixture.head, head])
    expect(preplan.status, preplan.stderr).toBe(0)
    expect(preplan.stdout).toBe("install true\ncheck quality\n")
    const paths = changedFiles(fixture.root, { base: fixture.head, head })
    expect(paths).toEqual([path])
    expect(suites(plan(paths))).toEqual(["image-pair"])
  }))

it.effect("fails closed when the comparison base is invalid or absent", () =>
  withFixtureEffect((fixture) => {
    const invalid = run("bun", [planner, "--help", fixture.head], fixture.root)
    expect(invalid.status).toBe(2)
    expect(invalid.stderr).toBe("usage: browser-plan.ts <base> <head>\n")
    expect(invalid.stdout).toBe("")
    const result = run("bun", [planner, "0".repeat(40), fixture.head], fixture.root)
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
    fixture.write("packages/test-kit/fixtures/cart-bundle.ts", "base only\n")
    const base = fixture.commit("base advanced")
    fixture.git("checkout", "--detach", fork)
    const destination = `${suiteRoot}/video-marks/video-marks.spec.ts`
    fixture.git("mv", source, destination)
    const head = fixture.commit("moved source")
    const result = run("bun", [planner, base, head], fixture.root, { ...process.env, TURBO_BIN: turboBin })
    expect(result.status, result.stderr).toBe(0)
    const mocked = plan([source, destination])
    expect(suites(mocked)).toEqual(["image-pair", "video-marks"])
    expect(result.stdout).toBe(`${JSON.stringify(mocked)}\n`)
  }))

it.effect("supplies the prebuilt web, frame and extension to docker-deploy", () =>
  Effect.sync(() => {
    const result = plan([`${suiteRoot}/docker-deploy/deploy.spec.ts`])
    expect(suites(result)).toEqual(["docker-deploy"])
    expect(result.include[0]?.prerequisites).toBe(
      ["extension", "server", "test-kit", "web"].map(name => `@easter-review-desk/${name}#build`).join(" "),
    )
  }))

it.effect("includes the build prerequisites from the selected assembled MCP task", () =>
  Effect.sync(() => {
    const result = plan([`${suiteRoot}/assembled-mcp/assembled-mcp.spec.ts`])
    expect(suites(result)).toEqual(["assembled-mcp"])
    expect(result.include[0]?.prerequisites).toBe(
      ["server", "test-kit", "web"].map(name => `@easter-review-desk/${name}#build`).join(" "),
    )
  }))

const prefix = "@easter-review-desk/test-kit#browser:"
function task(taskId: string, ...dependencies: string[]) {
  return { taskId, dependencies }
}

function matrix(ids: string[], nodes: ReturnType<typeof task>[]) {
  vi.mocked(affectedTasks).mockReturnValueOnce(ids.map((id) => task(id)))
  if (ids.length > 0) vi.mocked(taskGraph).mockReturnValue(nodes)
  return browserPlan(workspaceRoot, "base", "head")
}

const sizes = [0, 1, policy.maxBrowserGroups, policy.maxBrowserGroups + 1, all.length]
it.effect.each([...new Set(sizes.filter(size => size <= all.length))])("balances %i suites independently of input order", (size) =>
  Effect.sync(() => {
    const expected = all.slice(0, size)
    expect(expected).toHaveLength(size)
    const ids = expected.map((suite) => prefix + suite)
    const nodes = ids.map((id) => task(id))
    const result = matrix(ids, nodes)
    expect(result).toEqual(matrix(ids.toReversed(), nodes.toReversed()))
    expect(suites(result)).toEqual(expected)
    expect(result.include).toHaveLength(Math.min(policy.maxBrowserGroups, size))
    const counts = result.include.map((group) => group.suites.split(" ").length)
    if (size > 0) expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
  }))

const pair = prefix + "image-pair"
const web = "@easter-review-desk/web#build"
const extension = "@easter-review-desk/extension#build"

it.effect.each([
  { ids: [pair, pair], nodes: [task(pair)], error: "duplicate or foreign" },
  { ids: [prefix + "unknown"], nodes: [], error: "duplicate or foreign" },
  { ids: [pair], nodes: [], error: "missing" },
  { ids: [pair], nodes: [task(pair), task(pair)], error: "duplicate" },
  { ids: [pair], nodes: [task(pair), task(prefix + "inbox")], error: "foreign" },
  { ids: [pair], nodes: [task(pair), task(web)], error: "foreign" },
  { ids: [pair], nodes: [task(pair, web)], error: "missing" },
  { ids: [pair], nodes: [task(pair, "--bad")], error: "invalid" },
  { ids: [pair], nodes: [task(pair, web), task(web, web)], error: "cyclic" },
])("rejects $error browser graph data %#", ({ ids, nodes, error }) => Effect.sync(() => {
  expect(() => matrix(ids, nodes)).toThrow(error)
}))

it.effect("unites shared builds only within their group", () => Effect.sync(() => {
  const selected = all.slice(0, policy.maxBrowserGroups + 1)
  const ids = selected.map(suite => prefix + suite)
  const nodes = ids.map((id, index) => {
    if (index === 0) return task(id, web)
    return index === ids.length - 1 ? task(id, web, extension) : task(id)
  })
  const result = matrix(ids, [...nodes, task(web), task(extension)])
  const count = Math.min(policy.maxBrowserGroups, selected.length)
  expect(result.include).toEqual(selected.slice(0, count).map((suite, index) => {
    const last = index === (selected.length - 1) % count
    return {
      id: index + 1,
      suites: [suite, ...selected.slice(count + index)].join(" "),
      prerequisites: last ? `${extension} ${web}` : index === 0 ? web : "",
    }
  }))
}))
