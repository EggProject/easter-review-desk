import { execFileSync } from "node:child_process"
import { access, cp, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import webSettings from "../../apps/web/config.json" with { type: "json" }
import screenSettings from "../../packages/test-kit/config/i18n-screens.json" with { type: "json" }
import { bundleArgs } from "../../packages/test-kit/browser/inbox/bundle.ts"
import { suite as bundleSettings } from "../../packages/test-kit/browser/inbox/config.ts"
import { settings } from "../../packages/test-kit/browser/theme-screens/settings.ts"
import { config } from "@easter-review-desk/browser-harness/config"

const root = resolve(import.meta.dirname, "../..")

// Share installed packages, but keep node_modules/.vite and loader caches private.
async function linkDependencies(folder: string, project: string) {
  const source = join(root, project, "node_modules")
  const target = join(folder, project, "node_modules")
  await mkdir(target, { recursive: true })
  for (const name of await readdir(source)) {
    if (!name.startsWith(".") || name === ".bin") await symlink(join(source, name), join(target, name))
  }
}

function probeConfiguration(extension: boolean) {
  const { id, file } = settings.probe
  const extraThemes = [{ id, file: resolve(root, file) }]
  // Keep the production plugin order, including WXT's apply predicate for entrypoint discovery.
  return `import { themePlugin } from "@easter-review-desk/theme-boot/vite/plugin"
import original from "./${extension ? "wxt" : "vite"}.config.ts"
${extension ? "" : 'import { config } from "./src/config.ts"'}
function withProbe(options) {
  const theme = themePlugin({
    ${extension ? 'boot: "external", initialMode: "dark"' : 'boot: "inline", initialMode: config.theme'},
    extraThemes: ${JSON.stringify(extraThemes)}
  })
  const plugin = options.plugins.find(candidate => candidate.name === theme.name)
  if (!plugin) throw new Error("Missing theme plugin in production configuration")
  Object.assign(plugin, theme)
  return options
}
export default ${extension
    ? "{ ...original, vite: (...parameters) => withProbe(original.vite(...parameters)) }"
    : "environment => withProbe(original(environment))"}
`
}

type Page = "light" | "dark" | "extension" | "web-controls" | "extension-controls"

async function buildCopy(destination: string, variant: Page) {
  const folder = await mkdtemp(join(tmpdir(), "browser-theme-"))
  try {
    const extension = variant === "extension" || variant === "extension-controls"
    const controlsPage = variant === "web-controls" || variant === "extension-controls"
    const project = extension ? "apps/extension" : "apps/web"
    const directory = join(folder, project)
    const inputs = extension
      ? ["wxt.config.ts", "config.json"]
      : ["vite.config.ts", "build-options.ts", "index.html"]
    for (const file of ["src", "public", "package.json", "tsconfig.json", ...inputs]) {
      await cp(join(root, project, file), join(directory, file), { recursive: true })
    }
    await cp(join(root, "tsconfig.base.json"), join(folder, "tsconfig.base.json"))
    await linkDependencies(folder, "")
    await linkDependencies(folder, project)
    // Only the isolated build mounts the new controls at the production entrypoints.
    const wrapper = controlsPage ? (extension ? "wxt.config.ts" : "vite.config.ts") : "probe.config.ts"
    if (controlsPage) {
      await writeFile(join(directory, "public/review-settings.json"), JSON.stringify({
        layout: {
          ...webSettings.review,
          upperPct: webSettings.nested.firstPct,
          upperMinPct: webSettings.nested.minPct
        },
        popup: webSettings.popup,
        select: webSettings.select,
        inbox: webSettings.inbox,
        initialTab: webSettings.reviewTab,
        batchWidth: webSettings.batchWidth,
        comparison: webSettings.comparison,
        wideQuery: "(min-width: " + String(screenSettings.reviewWideWidth) + "px)"
      }))
      await cp(join(root, project, "test/controls.ts"), join(directory, "test/controls.ts"))
      await cp(join(root, "packages/test-kit/fixtures/prototype/media/recording.mp4"), join(directory, "public/recording.mp4"))
      if (extension) {
        await cp(join(root, project, "test/controls.css"), join(directory, "test/controls.css"))
        for (const file of ["reference-screens.tsx", "reference-options.tsx", "reference-panel.tsx"]) {
          await cp(join(root, project, "test", file), join(directory, "test", file))
        }
        for (const page of ["options", "sidepanel"]) {
          const sizing = page === "sidepanel" ? 'import "./height.css"\n' : ""
          await writeFile(join(directory, "src/entrypoints", page, "main.tsx"), 'import "../../../test/controls.ts"\n' + sizing)
        }
      } else {
        for (const file of [
          "reference-controls.tsx", "reference-feedback.tsx", "reference-fields.tsx", "reference-overlays.tsx",
          "reference-choices.tsx", "reference-layout.tsx", "reference-actions.tsx", "reference-media.tsx",
          "reference-desk-shell.tsx", "reference-desk-account.tsx", "reference-desk-decisions.tsx",
          "reference-marks.tsx", "reference-review.tsx", "reference-review-images.tsx", "reference-review-batches.tsx",
        ]) {
          await cp(join(root, project, "test", file), join(directory, "test", file))
        }
        await writeFile(join(directory, "src/main.tsx"), 'import "../test/controls.ts"\n')
      }
    } else {
      await writeFile(join(directory, wrapper), probeConfiguration(extension))
    }
    const output = join(directory, extension ? config.extensionBuild : "dist")
    if (extension) {
      // The extension's Tailwind sources include the web app's shared controls.
      const controls = "apps/web/src/components/ui"
      await cp(join(root, controls), join(folder, controls), { recursive: true })
      execFileSync("bun", ["run", "wxt", "build", "--config", wrapper], { cwd: directory, stdio: "inherit" })
    } else {
      const policy = "scripts/warnings/vite.mts"
      await cp(join(root, policy), join(folder, policy))
      await writeFile(join(directory, "config.json"), JSON.stringify(controlsPage ? webSettings : { ...webSettings, theme: variant }))
      execFileSync("bun", [...bundleArgs(output, bundleSettings), "--config", wrapper], { cwd: directory, stdio: "inherit" })
    }
    await access(join(output, extension ? "manifest.json" : "index.html"))
    const name = controlsPage ? variant : extension ? "extension-probe" : `web-boot-${variant}`
    await cp(output, join(destination, name), { recursive: true })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

export async function buildControlPages(destination: string) {
  await buildCopy(destination, "web-controls")
  await buildCopy(destination, "extension-controls")
}

export async function buildThemePages(destination: string) {
  for (const variant of ["light", "dark", "extension"] as const) await buildCopy(destination, variant)
}
