import { execFileSync } from "node:child_process"
import { copyFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { compilerRuntimeAliasSource } from "../../src/browser/compiler-runtime-alias.ts"

export async function buildConnectedScreen(folder: string): Promise<string> {
  const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
  const source = join(web, "src")
  const dist = join(folder, "dist")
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
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/src/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwind()),
  base: "/screen/",
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(source)} },
    ${compilerRuntimeAliasSource},
  ] },
}))
`),
  ])
  execFileSync(process.execPath, [
    join(web, "node_modules/vite/bin/vite.js"), "build", folder, "--config", config,
  ], { cwd: web, stdio: "inherit" })
  return dist
}

export async function openConnectedDesk(page: Page, url: string, dist: string): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" })
  await page.route(`${url}/screen/index.html`, (route) => route.fulfill({ path: join(dist, "index.html") }))
  await page.route(`${url}/screen/assets/*`, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1)
    if (!name) throw new Error("Missing connected screen asset")
    return route.fulfill({ path: join(dist, "assets", name) })
  })
  let streams = 0
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/events") streams += 1
  })
  await page.goto(`${url}/screen/index.html`)
  await expect(page.getByRole("heading", { name: "Beküldések", exact: true })).toBeVisible()
  await expect.poll(() => streams).toBeGreaterThanOrEqual(2)
}
