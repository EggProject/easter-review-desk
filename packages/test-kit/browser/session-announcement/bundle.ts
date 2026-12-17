import { execFileSync } from "node:child_process"
import { copyFile, mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { buildInboxBundle } from "../inbox/bundle.ts"
import { compilerRuntimeAliasSource } from "../../src/browser/compiler-runtime-alias.ts"

export async function buildScreens(folder: string) {
  const inbox = join(folder, "inbox")
  buildInboxBundle(inbox)

  const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
  const source = join(web, "src")
  const assignment = join(folder, "assignment")
  await mkdir(assignment)
  await Promise.all([
    symlink(join(web, "node_modules"), join(assignment, "node_modules")),
    copyFile(new URL("../submissions/fixture-entry.jsx", import.meta.url), join(assignment, "fixture-entry.jsx")),
    writeFile(join(assignment, "index.html"), `<!doctype html>
<html lang="hu"><meta charset="utf-8"><title>Beküldések</title>
<div id="root"></div><script type="module" src="/fixture-entry.jsx"></script></html>`),
    writeFile(join(assignment, "fixture.css"), `@import ${JSON.stringify(join(source, "index.css"))};
@source ${JSON.stringify(source)};
`),
    writeFile(join(assignment, "vite.config.mts"), `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/src/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwind()),
  base: "/assignment/",
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(source)} },
    ${compilerRuntimeAliasSource},
  ] },
}))
`),
  ])
  execFileSync(process.execPath, [
    join(web, "node_modules/vite/bin/vite.js"), "build", assignment, "--config", join(assignment, "vite.config.mts"),
  ], { cwd: web, stdio: "inherit" })
  return { inbox, assignment: join(assignment, "dist") }
}
