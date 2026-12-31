import { expect, it } from "@effect/vitest"
import tailwindcss from "@tailwindcss/vite"
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { build, createLogger } from "vite"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { themePlugin, type ThemeOptions } from "@easter-review-desk/theme-boot/vite/plugin"

async function fixture(root: string, cacheDir: string, options: ThemeOptions, head: string) {
  const logger = createLogger("warn")
  const modules = join(root, "node_modules", "@easter-review-desk")
  await mkdir(modules, { recursive: true })
  await symlink(join(import.meta.dirname, "../../theme-styles"), join(modules, "theme-styles"))
  await writeFile(join(root, "index.html"), `<!doctype html><html>${head}<body>
    <script type="module" src="/main.js"></script></body></html>`)
  await writeFile(join(root, "main.js"), 'import "./entry.css"; document.body.id = "loaded";')
  await writeFile(join(root, "entry.css"), '@import "./nested.css";')
  await writeFile(join(root, "nested.css"), `@import "@easter-review-desk/theme-styles/index.css";`)
  await build({
    root, cacheDir, configFile: false, customLogger: logger,
    plugins: [themePlugin(options), tailwindcss()],
    build: { cssMinify: false },
  })
  expect(logger.hasWarned).toBe(false)
  const dist = join(root, "dist")
  const html = await readFile(join(dist, "index.html"), "utf8")
  const assets = join(dist, "assets")
  const sheet = (await readdir(assets)).find((file) => file.endsWith(".css"))
  if (!sheet) throw new Error("Missing theme stylesheet")
  const css = await readFile(join(assets, sheet), "utf8")
  for (const { id } of themeConfig.themes) expect(css).toContain(`[data-theme="${id}"]`)
  expect(css).toContain("--mark-red:")
  for (const family of ["Roboto", "JetBrainsMono"]) {
    const name = `OFL-${family}.txt`
    const notice = await readFile(join(import.meta.dirname, "../../theme-styles/src/themes/eggproject/assets/fonts", name))
    expect(await readFile(join(dist, "licenses/eggproject", name))).toEqual(notice)
  }
  return { dist, html, css }
}

function execute(source: string, stored: string | null, dark: boolean) {
  const dataset = {}
  runInNewContext(source, {
    document: { documentElement: { dataset } },
    localStorage: { getItem: (key: string) => key === themeConfig.storageKey ? stored : null },
    matchMedia: () => ({ matches: dark }),
  })
  return dataset
}

it("builds nested imports and distinct boot scripts concurrently with one cache, even without a head", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-plugin-"))
  try {
    const cache = join(root, "cache")
    const extra = { id: "sample", file: join(root, "sample.css") }
    await writeFile(extra.file, '[data-theme="sample"] { --probe: sample; }')
    const [web, extension] = await Promise.all([
      fixture(join(root, "web"), cache, { boot: "inline", initialMode: "light", extraThemes: [extra] }, ""),
      fixture(join(root, "extension"), cache, { boot: "external", initialMode: "dark" }, "<head><title>Panel</title></head>"),
    ])
    const files = (await readdir(cache)).filter((file) => file.endsWith(".css"))
    expect(files).toHaveLength(2)
    expect(web.css).toContain("--probe: sample;")
    expect(extension.css).not.toContain("--probe")
    expect(web.html).toMatch(/<script>[\s\S]*?<\/script>[\s\S]*?<script type="module"/)
    expect(web.html).toContain(JSON.stringify(themeConfig.storageKey))
    expect(web.html).toContain(JSON.stringify([...themeConfig.themes.map(({ id }) => id), extra.id]))
    const inline = /<script>([\s\S]*?)<\/script>/.exec(web.html)?.[1]
    if (!inline) throw new Error("Missing inline boot script")
    expect(execute(inline, extra.id, true)).toEqual({ theme: extra.id, mode: "light" })
    expect(await readdir(web.dist)).not.toContain("theme-boot.js")

    expect(extension.html).toMatch(/<head>\s*<script src="\/theme-boot.js"><\/script>[\s\S]*?<script type="module"/)
    expect(extension.html).not.toContain(themeConfig.storageKey)
    const source = await readFile(join(extension.dist, "theme-boot.js"), "utf8")
    expect(source).toContain(JSON.stringify(themeConfig.storageKey))
    expect(source).toContain(JSON.stringify(themeConfig.themes.map(({ id }) => id)))
    expect(execute(source, extra.id, false)).toEqual({ theme: themeConfig.default, mode: "dark" })
    expect(execute(source, themeConfig.default, false)).toMatchObject({ theme: themeConfig.default, mode: "light" })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
