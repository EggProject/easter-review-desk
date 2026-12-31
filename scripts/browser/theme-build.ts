import { execFileSync } from "node:child_process"
import { access, cp, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import webSettings from "../../packages/review-state/config.json" with { type: "json" }
import { bundleArgs } from "../../packages/test-kit/browser/inbox/bundle.ts"
import { suite as bundleSettings } from "../../packages/test-kit/browser/inbox/config.ts"
import { settings } from "../../packages/test-kit/browser/theme-screens/settings.ts"
import { config } from "../../packages/test-kit/src/config.ts"

const root = resolve(import.meta.dirname, "../..")

// Share installed packages, but keep node_modules/.vite and loader caches private.
async function linkDependencies(folder: string, project: string, isolated: readonly string[] = []) {
  const source = join(root, project, "node_modules")
  const target = join(folder, project, "node_modules")
  await mkdir(target, { recursive: true })
  for (const name of await readdir(source)) {
    if (name.startsWith(".") && name !== ".bin") continue
    if (name !== "@easter-review-desk" || isolated.length === 0) {
      await symlink(join(source, name), join(target, name))
      continue
    }
    await mkdir(join(target, name))
    for (const dependency of await readdir(join(source, name))) {
      const directory = isolated.includes(dependency) ? join(folder, "packages") : join(source, name)
      await symlink(join(directory, dependency), join(target, name, dependency))
    }
  }
}

function probeConfiguration(extension: boolean) {
  const { id, file } = settings.probe
  const extraThemes = [{ id, file: resolve(root, file) }]
  // Keep the production plugin order, including WXT's apply predicate for entrypoint discovery.
  return `import { themePlugin } from "@easter-review-desk/theme/vite/plugin"
import original from "./${extension ? "wxt" : "vite"}.config.ts"
${extension ? "" : 'import { config } from "@easter-review-desk/review-state/config"'}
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

async function buildCopy(destination: string, variant: "light" | "dark" | "extension") {
  const folder = await mkdtemp(join(tmpdir(), "browser-theme-"))
  try {
    const extension = variant === "extension"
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
    // The application and navigation hooks must share the same state and theme settings.
    const isolated = extension ? [] : ["desk-navigation", "review-state"]
    for (const name of isolated) {
      const workspace = join("packages", name)
      for (const path of ["src", "package.json", "tsconfig.json"]) {
        await cp(join(root, workspace, path), join(folder, workspace, path), { recursive: true })
      }
      await linkDependencies(folder, workspace, isolated)
    }
    await linkDependencies(folder, project, isolated)
    const wrapper = "probe.config.ts"
    await writeFile(join(directory, wrapper), probeConfiguration(extension))
    const output = join(directory, extension ? config.extensionBuild : "dist")
    if (extension) {
      // The extension's Tailwind sources include the web app's shared controls.
      const controls = "apps/web/src/components/ui"
      await cp(join(root, controls), join(folder, controls), { recursive: true })
      execFileSync("bun", ["run", "wxt", "build", "--config", wrapper], { cwd: directory, stdio: "inherit" })
    } else {
      const policy = "scripts/warnings/vite.mts"
      await cp(join(root, policy), join(folder, policy))
      await writeFile(join(folder, "packages/review-state/config.json"), JSON.stringify({ ...webSettings, theme: variant }))
      execFileSync("bun", [...bundleArgs(output, bundleSettings), "--config", wrapper], { cwd: directory, stdio: "inherit" })
    }
    await access(join(output, extension ? "manifest.json" : "index.html"))
    await cp(output, join(destination, extension ? "extension-probe" : `web-boot-${variant}`), { recursive: true })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

export async function buildThemePages(destination: string) {
  for (const variant of ["light", "dark", "extension"] as const) await buildCopy(destination, variant)
}
