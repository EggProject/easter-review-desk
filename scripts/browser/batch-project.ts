import { symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { compilerRuntimeAliasSource } from "@easter-review-desk/browser-harness/browser/compiler-runtime-alias"

const web = fileURLToPath(new URL("../../apps/web", import.meta.url))
const src = join(web, "src")
const effect = fileURLToPath(import.meta.resolve("effect"))

export async function writeBatch(root: string, main: string) {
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
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../apps/web/build-options.ts", import.meta.url)))}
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
  return join(root, "dist")
}
