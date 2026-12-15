import { execFileSync } from "node:child_process"
import { copyFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page } from "@playwright/test"

export async function buildScreen(folder: string) {
  const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
  const source = join(web, "src")
  const config = join(folder, "vite.config.mts")
  await Promise.all([
    symlink(join(web, "node_modules"), join(folder, "node_modules")),
    copyFile(new URL("../submissions/fixture-entry.jsx", import.meta.url), join(folder, "fixture-entry.jsx")),
    writeFile(join(folder, "index.html"), `<!doctype html>
<html lang="hu"><meta charset="utf-8"><title>Beküldések</title>
<div id="root"></div><script type="module" src="/fixture-entry.jsx"></script></html>`),
    writeFile(join(folder, "fixture.css"), `@import ${JSON.stringify(join(source, "index.css"))};
@source ${JSON.stringify(source)};
`),
    writeFile(config, `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
export default defineConfig({
  base: "/screen/",
  plugins: [react(), tailwind()],
  resolve: { alias: { "@": ${JSON.stringify(source)} } },
})
`),
  ])
  execFileSync(process.execPath, [
    join(web, "node_modules/vite/bin/vite.js"), "build", folder, "--config", config,
  ], { cwd: web, stdio: "inherit" })
  return join(folder, "dist")
}

export async function openScreen(page: Page, address: string, dist: string, sentAt: string) {
  await page.route(`${address}/screen/index.html`, (route) => route.fulfill({ path: join(dist, "index.html") }))
  await page.route(`${address}/screen/assets/*`, (route) =>
    route.fulfill({ path: join(dist, "assets", new URL(route.request().url()).pathname.split("/").at(-1) ?? "") }))
  await page.clock.setFixedTime(Date.parse(sentAt) + 25 * 60_000)
  await page.goto(`${address}/screen/index.html`)
}
