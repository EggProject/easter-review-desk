import { probeBase } from "../arrival-notification/config.ts"
import { execFileSync } from "node:child_process"
import { copyFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export async function buildProbe(folder: string): Promise<string> {
  const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
  const source = join(web, "src")
  const config = join(folder, "vite.config.mts")
  await Promise.all([
    symlink(join(web, "node_modules"), join(folder, "node_modules")),
    copyFile(new URL("probe.jsx", import.meta.url), join(folder, "probe.jsx")),
    writeFile(join(folder, "index.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Live desk</title>
<div id="root"></div><script type="module" src="/probe.jsx"></script></html>`),
    writeFile(join(folder, "fixture.css"), `@import ${JSON.stringify(join(source, "index.css"))};
@source ${JSON.stringify(source)};
`),
    writeFile(config, `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwind()),
  base: ${JSON.stringify(probeBase)},
  resolve: { alias: { "@": ${JSON.stringify(source)} } },
}))
`),
  ])
  execFileSync(process.execPath, [
    join(web, "node_modules/vite/bin/vite.js"), "build", folder, "--config", config,
  ], { cwd: web, stdio: "inherit" })
  return join(folder, "dist")
}
