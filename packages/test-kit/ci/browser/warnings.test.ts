import { spawn } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

const fixtures = ["batch-marking", "batch-results", "html-mark-capture", "arrival-notification"]

it.live.each(fixtures)("%s rejects a build warning before readiness", (fixture) =>
  Effect.promise(async () => {
    const folder = await mkdtemp(join(tmpdir(), "fixture-warning-"))
    try {
      const entry = fileURLToPath(new URL("../../../../scripts/browser/prebuild.ts", import.meta.url))
      const launcher = join(folder, "launch.mts")
      const preload = join(folder, "probe.mts")
      await writeFile(launcher, `import { buildPage } from ${JSON.stringify(entry)}
await buildPage(${JSON.stringify(fixture)}, import.meta.dirname)
console.log("ready")
`)
      // Exercise the generated configuration in the launcher’s child. The fake
      // bundler emits its warning at the same onLog boundary as Rolldown.
      const probe = `const { default: configure } = await import(process.argv.at(-1))
const config = await configure({ command: "build", mode: "production" })
config.build.rolldownOptions.onLog("warn", {
  plugin: "fixture-warning-probe", message: "Actionable fixture warning probe",
}, () => {})
`
      await writeFile(preload, `import { execFileSync } from "node:child_process"
import { mock } from "bun:test"

const run = execFileSync
mock.module("node:child_process", () => ({
  execFileSync(command, args, options) {
    const config = args[args.indexOf("--config") + 1]
    if (!args[0].endsWith("/vite/bin/vite.js") || args[args.indexOf("--logLevel") + 1] !== "warn") {
      throw new Error("Expected the fixture's warning-level Vite build")
    }
    return run(command, ["-e", ${JSON.stringify(probe)}, config], options)
  },
}))
`)
      const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
        const child = spawn("bun", ["--preload", preload, launcher], {
          stdio: ["ignore", "pipe", "pipe"],
        })
        let stdout = ""
        let stderr = ""
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          stdout += chunk
          if (stdout.includes("\n")) child.kill()
        })
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
        child.once("error", reject)
        child.once("close", (code) => { resolve({ code, stdout, stderr }) })
      })
      expect(result.stderr).toContain("[plugin fixture-warning-probe] Actionable fixture warning probe")
      expect(result.code, result.stderr).toBeGreaterThan(0)
      expect(result.stdout).toBe("")
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }))
