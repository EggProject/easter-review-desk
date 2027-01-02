import { readFileSync } from "node:fs"
import { join } from "node:path"
import graph from "../../../turbo.json" with { type: "json" }
import { planner } from "../../../.github/scripts/config.ts"
import type { Fixture } from "./fixture.ts"

// Expected clients are independent of workspace discovery and the generated task graph.
export const controlPackages = [
  "ui-alert", "ui-alert-dialog", "ui-avatar", "ui-badge", "ui-breadcrumb", "ui-button", "ui-button-group",
  "ui-card", "ui-checkbox", "ui-collapsible", "ui-command", "ui-compare-slider", "ui-context-menu",
  "ui-decision-text", "ui-dialog", "ui-direction", "ui-dropdown-menu", "ui-empty", "ui-error-state",
  "ui-field", "ui-hover-card", "ui-input", "ui-input-group", "ui-item", "ui-kbd", "ui-label", "ui-media-player",
  "ui-popover", "ui-progress", "ui-radio-group", "ui-resizable", "ui-review-desk-logo", "ui-scroll-area",
  "ui-select", "ui-separator", "ui-sheet", "ui-sidebar", "ui-skeleton", "ui-slider", "ui-spinner",
  "ui-switch", "ui-table", "ui-tabs", "ui-textarea", "ui-toast", "ui-toggle", "ui-toggle-group",
  "ui-tooltip",
  "ui-mark-color-picker", "ui-mark-editor", "ui-mark-shape-picker", "ui-picture-mark-form",
  "screen-authorize", "screen-consent", "screen-decisions", "screen-inbox",
  "screen-session-error", "screen-sign-in", "screen-submissions", "ui-account",
  "ui-app-header", "ui-app-ready", "ui-app-sidebar", "ui-archived-thumbnail",
  "ui-arrival-notifier", "ui-assign-dialog", "ui-command-palette", "ui-decision-sheet",
  "ui-decisions-table", "ui-decisions-toolbar", "ui-enable-notifications", "ui-inbox-badges",
  "ui-inbox-list", "ui-inbox-preview", "ui-inbox-toolbar", "ui-keyboard-help",
  "ui-nav-main", "ui-submission-card", "ui-theme-switcher",
  "ui-picture-mark-list", "ui-picture-mark-overlay", "ui-pixel-width", "ui-review-decision",
  "ui-review-details", "ui-review-draft", "ui-review-frame", "ui-review-side-panel",
  "ui-batch-detail", "ui-batch-parts", "ui-batch-result", "ui-decided-frames",
  "ui-frame-comment", "ui-frame-picture", "ui-ok-question", "ui-image-toolbar",
  "ui-image-views", "ui-image-warnings", "ui-mobile-image-toolbar", "screen-batch",
  "screen-review-image",
]

export const webTest = "apps/web/test/capture/client.test.ts"
export const extensionTest = "apps/extension/test/capture/client.test.ts"
export const webScreen = "apps/web/src/screens/inbox.ts"
export const controlTest = "apps/deploy/test/control.test.ts"
export const webBuild = "@easter-review-desk/web#build"
export const dialogBuild = "@easter-review-desk/ui-dialog#build"
export const buttonBuild = "@easter-review-desk/ui-button#build"
export const webTask = "@easter-review-desk/web#test"
export const extensionTask = "@easter-review-desk/extension#test"
const prefix = "@easter-review-desk/test-kit#browser:"

// Reuse registered workspaces in an isolated repository. The dialog keeps
// the same public contract as its button moves into a separate dependency.
export function clientFixture(fixture: Fixture, separate: boolean) {
  const folder = separate ? "packages/ui-button" : "packages/ui-dialog"
  const button = folder + "/src/button.ts"
  const style = folder + "/src/tokens.css"
  const catalogue = folder + "/locales/hu/common.json"
  const settings = folder + "/config.json"
  const dialog = "packages/ui-dialog/src/dialog.ts"
  fixture.write(button, 'import "./button.css"\nexport const label = async () => (await Bun.file(new URL("../config.json", import.meta.url)).json()).active && Bun.file(new URL("../locales/hu/common.json", import.meta.url)).json()')
  fixture.write(folder + "/src/button.css", '@import "./tokens.css";')
  fixture.write(style, ":root { --ink: blue }")
  fixture.write(catalogue, '{"label":"Send"}')
  fixture.write(settings, '{"active":true}')
  fixture.write(dialog, 'export { label } from "../../' + button.slice("packages/".length) + '"')
  fixture.write(".github/scripts/test-inputs.json", JSON.stringify({ [button]: [catalogue, settings] }))
  fixture.write(webScreen, "export const title = 'Inbox'")
  fixture.write(webTest, 'import "../../../../' + dialog + '"\nimport "../../src/screens/inbox.ts"')
  fixture.write(extensionTest, 'import "../../../../' + dialog + '"')
  fixture.write(controlTest, "export {}")
  fixture.append(".gitignore", "dist/\n")
  for (const client of ["apps/web", "apps/extension", "packages/ui-dialog", "packages/ui-button"]) {
    const file = client + "/package.json"
    const manifest: unknown = JSON.parse(readFileSync(join(fixture.root, file), "utf8"))
    if (!manifest || typeof manifest !== "object" || !("scripts" in manifest) ||
      !manifest.scripts || typeof manifest.scripts !== "object") throw new Error("Missing scripts for " + client)
    fixture.write(file, JSON.stringify({
      ...manifest,
      scripts: { ...manifest.scripts, build: "bun build.ts", test: "bun check.ts" },
    }))
    const input = client === folder ? "locales/hu/common.json"
      : client === "packages/ui-dialog" ? "../ui-button/dist/label" : "../../packages/ui-dialog/dist/label"
    fixture.write(client + "/build.ts", `await Bun.write("dist/label", Bun.file("${input}"))`)
    fixture.write(client + "/check.ts", 'await Bun.write("dist/test", Bun.file("dist/label"))')
  }
  const sources = [button, style, folder + "/src/button.css", catalogue, settings, dialog]
  const suite = (paths: string[]) => ({
    inputs: paths.map(input => "$TURBO_ROOT$/" + input), dependsOn: [webBuild],
  })
  fixture.write(planner.graph, JSON.stringify({
    futureFlags: graph.futureFlags,
    tasks: {
      build: { dependsOn: ["^build"], outputs: ["dist/label"] },
      typecheck: {}, lint: {},
      test: { dependsOn: ["build"], outputs: ["dist/test"] },
      [webTask]: { cache: false, dependsOn: ["build"] },
      [prefix + "inbox"]: suite([...sources, webScreen]),
      [prefix + "extension-capture"]: suite(sources),
      [prefix + "docker-deploy"]: suite([controlTest]),
    },
  }))
  return { button, style, catalogue, settings, screen: webScreen }
}
