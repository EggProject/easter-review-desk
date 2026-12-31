import { copyFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { compilerRuntimeAliasSource } from "@easter-review-desk/browser-harness/browser/compiler-runtime-alias"

export async function writeProject(folder: string, base: string) {
  const web = fileURLToPath(new URL("../../apps/web/", import.meta.url))
  const source = join(web, "src")
  const config = join(folder, "vite.config.mts")
  await Promise.all([
    symlink(join(web, "node_modules"), join(folder, "node_modules")),
    copyFile(new URL("../../packages/test-kit/browser/submissions/fixture-entry.jsx", import.meta.url), join(folder, "fixture-entry.jsx")),
    writeFile(join(folder, "index.html"), `<!doctype html>
<html lang="hu"><meta charset="utf-8"><title>Beküldések</title>
<div id="root"></div><script type="module" src="/fixture-entry.jsx"></script></html>`),
    writeFile(join(folder, "fixture.css"), `@import ${JSON.stringify(join(source, "index.css"))};
@source ${JSON.stringify(source)};
`),
    writeFile(config, `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwind()),
  base: ${JSON.stringify(base)},
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(source)} },
    ${compilerRuntimeAliasSource},
  ] },
}))
`),
  ])
  return join(folder, "dist")
}
