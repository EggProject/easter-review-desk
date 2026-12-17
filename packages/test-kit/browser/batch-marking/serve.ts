import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { main } from "./fixture-entry.ts"
import { compilerRuntimeAliasSource } from "../../src/browser/compiler-runtime-alias.ts"

const web = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const src = join(web, "src")
const effect = fileURLToPath(import.meta.resolve("effect"))
const root = await mkdtemp(join(tmpdir(), "batch-marking-web-"))
const dist = join(root, "dist")
process.on("exit", () => {
  rmSync(root, { recursive: true, force: true })
})
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => process.exit(0))
}

await symlink(join(web, "node_modules"), join(root, "node_modules"))
await Promise.all([
  writeFile(join(root, "index.html"), `<!doctype html><html lang="hu">
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<div id="root"></div><script type="module" src="/main.tsx"></script></html>`),
  writeFile(join(root, "main.tsx"), main),
  writeFile(join(root, "fixture.css"), `@import "${src}/index.css";\n@source "${src}";`),
  writeFile(join(root, "vite.config.mts"), `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/src/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(root)},
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(src)} },
    ${compilerRuntimeAliasSource},
    { find: /^effect$/, replacement: ${JSON.stringify(effect)} },
  ] },
}))`),
])
execFileSync(process.execPath, [
  join(web, "node_modules/vite/bin/vite.js"), "build", "--config",
  join(root, "vite.config.mts"), "--outDir", dist, "--logLevel", "warn",
], { cwd: web, stdio: ["ignore", 2, 2] })

const assets = await readdir(join(dist, "assets"))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(Bun.file(join(dist, "index.html"))) },
    ...Object.fromEntries(assets.map((name) =>
      [`/assets/${name}`, { GET: () => new Response(Bun.file(join(dist, "assets", name))) }]
    )),
  },
  fetch: () => new Response(null, { status: 404 }),
})
console.log(JSON.stringify({ url: server.url.origin }))
