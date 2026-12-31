import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, it } from "@effect/vitest"
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { build, createLogger, resolveConfig } from "vite"
import extension from "../../wxt.config.ts"

async function options(root: string) {
  const config = await extension.vite?.({ command: "build", mode: "production", browser: "chrome", manifestVersion: 3 })
  return { ...config, root, configFile: false } as const
}

it("keeps theme imports out of the WXT entrypoint discovery directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "extension-import-"))
  try {
    // WXT sets its cache directory to the project root for the server-side importer.
    await resolveConfig({
      ...await options(root), cacheDir: root, environments: { inline: { consumer: "server" } },
    }, "serve")
    expect((await readdir(root)).filter(name => name.endsWith(".css"))).toEqual([])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it("boots both extension pages in dark mode before their modules without inline scripts", async () => {
  const root = await mkdtemp(join(tmpdir(), "extension-pages-"))
  const pages = ["options", "sidepanel"]
  try {
    for (const name of pages) {
      const dir = join(root, name)
      await mkdir(dir)
      await copyFile(join(import.meta.dirname, "../../src/entrypoints", name, "index.html"), join(dir, "index.html"))
      await writeFile(join(dir, "main.tsx"), 'document.body.id = "mounted"')
    }
    const logger = createLogger("warn")
    await build({
      ...await options(root), customLogger: logger,
      build: { rolldownOptions: { input: pages.map(name => join(root, name, "index.html")) } },
    })
    expect(logger.hasWarned).toBe(false)
    for (const name of pages) {
      const html = await readFile(join(root, "dist", name, "index.html"), "utf8")
      expect(html).toMatch(/<head>\s*<script src="\/theme-boot\.js"><\/script>/)
      expect(html).toMatch(/<script type="module"[^>]* src="[^"]+"><\/script>/)
      expect(html.match(/<script\b/g)).toHaveLength(2)
    }
    const script = await readFile(join(root, "dist", "theme-boot.js"), "utf8")
    for (const stored of [null, "unknown", themeConfig.default]) {
      const dataset = {}
      runInNewContext(script, {
        document: { documentElement: { dataset } },
        localStorage: { getItem: () => stored },
        matchMedia: () => ({ matches: false }),
      })
      expect(dataset).toMatchObject({ theme: themeConfig.default, mode: stored === themeConfig.default ? "light" : "dark" })
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
