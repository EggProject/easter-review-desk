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
      const entry = fileURLToPath(new URL(`../../browser/${fixture}/${fixture === "arrival-notification" ? "bundle" : "serve"}.ts`, import.meta.url))
      const launcher = join(folder, "launch.mts")
      const preload = join(folder, "probe.mts")
      if (fixture === "arrival-notification") {
        await writeFile(launcher, `import { buildProbe } from ${JSON.stringify(entry)}
await buildProbe(import.meta.dirname)
console.log("ready")
`)
      }
      // Inject at the Vite call so the launcher still builds and handles its real child process.
      await writeFile(preload, `import { execFileSync } from "node:child_process"
import { renameSync, writeFileSync } from "node:fs"
import { basename } from "node:path"
import { mock } from "bun:test"

const runBuild = execFileSync
mock.module("node:child_process", () => ({
  execFileSync(command, args, options) {
    const config = args[args.indexOf("--config") + 1]
    if (!args[0].endsWith("/vite/bin/vite.js") || args[args.indexOf("--logLevel") + 1] !== "warn") {
      throw new Error("Expected the fixture's warning-level Vite build")
    }
    const original = config + ".original.mts"
    renameSync(config, original)
    writeFileSync(config, 'import base from ' + JSON.stringify("./" + basename(original)) + '\\n' +
      'export default (env) => { const config = base(env); return { ...config, plugins: [...config.plugins, {' +
      'name: "fixture-warning-probe", buildStart() { this.warn("Actionable fixture warning probe") }' +
      '}] } }')
    return runBuild(command, args, options)
  },
}))
`)
      const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
        const child = spawn("bun", ["--preload", preload, fixture === "arrival-notification" ? launcher : entry], {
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
