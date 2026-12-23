import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const cli = fileURLToPath(new URL("dist/esm/cli.js", import.meta.resolve("i18next-cli/package.json")))

export function checkTranslations(cwd: URL | string, args: string[]) {
  const run = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
    // Loading i18next.config.ts through Jiti must not populate a shared disk cache.
    env: { ...process.env, CI: "true", NO_COLOR: "1", JITI_FS_CACHE: "false" },
  })
  if (run.error) throw run.error
  return { status: run.status, output: run.stdout + run.stderr }
}
