import { readFileSync } from "node:fs"
import { join } from "node:path"
import graph from "../../../../turbo.json" with { type: "json" }
import { planner } from "../../../../.github/scripts/config.ts"
import type { Fixture } from "./fixture.ts"

export const webTest = "apps/web/test/capture/client.test.ts"
export const extensionTest = "apps/extension/test/capture/client.test.ts"
export const webScreen = "apps/web/src/screens/inbox.ts"
export const controlTest = "apps/deploy/test/control.test.ts"
export const webBuild = "@easter-review-desk/web#build"
export const themeBuild = "@easter-review-desk/theme-styles#build"
export const buttonBuild = "@easter-review-desk/mark-drawing#build"
export const webTask = "@easter-review-desk/web#test"
export const extensionTask = "@easter-review-desk/extension#test"
const prefix = "@easter-review-desk/test-kit#browser:"

// Reuse registered workspaces in an isolated repository. The dialog keeps
// the same public contract as its button moves into a separate dependency.
export function clientFixture(fixture: Fixture, separate: boolean) {
  const folder = separate ? "packages/mark-drawing" : "packages/theme-styles"
  const button = folder + "/src/button.ts"
  const style = folder + "/src/tokens.css"
  const catalogue = folder + "/locales/hu/common.json"
  const settings = folder + "/config.json"
  const dialog = "packages/theme-styles/src/dialog.ts"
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
  for (const client of ["apps/web", "apps/extension", "packages/theme-styles", "packages/mark-drawing"]) {
    const file = client + "/package.json"
    const manifest: unknown = JSON.parse(readFileSync(join(fixture.root, file), "utf8"))
    if (!manifest || typeof manifest !== "object" || !("scripts" in manifest) ||
      !manifest.scripts || typeof manifest.scripts !== "object") throw new Error("Missing scripts for " + client)
    fixture.write(file, JSON.stringify({
      ...manifest,
      scripts: { ...manifest.scripts, build: "bun build.ts", test: "bun check.ts" },
    }))
    const input = client === folder ? "locales/hu/common.json"
      : client === "packages/theme-styles" ? "../mark-drawing/dist/label" : "../../packages/theme-styles/dist/label"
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
