import { execFileSync } from "node:child_process"
import { copyFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export async function buildProbe(folder: string): Promise<string> {
  const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
  const webSource = join(web, "src")
  const dist = join(folder, "dist")
  const config = join(folder, "vite.config.mts")
  await Promise.all([
    symlink(join(web, "node_modules"), join(folder, "node_modules")),
    ...["index.html", "screen.jsx"].map((name) =>
      copyFile(new URL(name, import.meta.url), join(folder, name))),
    writeFile(join(folder, "fixture.css"), `@import ${JSON.stringify(join(webSource, "index.css"))};
@source ${JSON.stringify(webSource)};
`),
    writeFile(config, `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/src/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwind()),
  base: "/probe/",
  resolve: { alias: { "@": ${JSON.stringify(webSource)} } },
}))
`),
  ])
  execFileSync(process.execPath, [
    join(web, "node_modules/vite/bin/vite.js"), "build", folder,
    "--config", config,
  ], { cwd: web, stdio: "inherit" })
  return dist
}
