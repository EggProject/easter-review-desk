import { spawnSync } from "node:child_process"
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

const web = fileURLToPath(new URL("../../", import.meta.url))
const cases = [
  { source: "rolldown", diagnostic: /MODULE_LEVEL_DIRECTIVE.*"use memo".*directive\.js/, location: "directive.js:1:1" },
  { source: "circular dependency", diagnostic: /CIRCULAR_DEPENDENCY.*entry\.js.*directive\.js/ },
  { source: "rolldown plugin", diagnostic: /Plugin warning probe/, location: "directive.js:2:1" },
  { source: "warn", diagnostic: /Vite warn probe/, location: "vite-logger.ts:7:2" },
  { source: "warnOnce", diagnostic: /Vite warnOnce probe/, location: "vite-logger.ts:7:2" },
  { source: "chunk size", diagnostic: /Some chunks are larger than 1 kB after minification/ },
]

it.live.each(cases)("$source fails a real build and accepts the clean control", ({ source, diagnostic, location }) =>
  Effect.promise(async () => {
    const root = await mkdtemp(join(tmpdir(), "web-build-warnings-"))
    try {
      const config = join(root, "vite.config.mts")
      const directive = join(root, "directive.js")
      await symlink(join(web, "node_modules"), join(root, "node_modules"))
      await writeFile(join(root, "index.html"), '<script type="module" src="/entry.js"></script>\n')
      await writeFile(join(root, "entry.js"), `import "./directive.js";\nconsole.log("${"x".repeat(2048)}");\n`)
      for (const warning of [false, true]) {
        const cycle = warning && source === "circular dependency" ? 'import "./entry.js";' : ""
        await writeFile(directive, `"use ${warning && source === "rolldown" ? "memo" : "client"}";\nconsole.log("directive probe");\n${cycle}\n`)
        await writeFile(config, `import webConfig from ${JSON.stringify(join(web, "vite.config.ts"))}
export default (env) => {
  const config = webConfig(env)
  return {
    ...config,
    build: {
      ...config.build,
      rolldownOptions: { ...config.build.rolldownOptions, checks: { circularDependency: true } },
      ${warning && source === "chunk size" ? "chunkSizeWarningLimit: 1" : ""}
    },
    plugins: [...config.plugins, {
      name: "warning-probe",
      config() { ${warning && source === "warn" ? 'this.warn("Vite warn probe at vite-logger.ts:7:2")' : ""} },
      transform(code, id) {
        ${warning && source === "rolldown plugin" ? `if (id.endsWith("/directive.js")) {
          this.warn({ code: "PROBE_CODE", message: "Plugin warning probe", frame: "probe frame", id, loc: { file: id, line: 2, column: 1 } })
        }` : ""}
      },
      configResolved(config) {
        console.log("ordinary warning text")
        ${warning && source === "warnOnce" ? 'config.logger.warnOnce("Vite warnOnce probe at vite-logger.ts:7:2")' : ""}
      },
    }],
  }
}
`)
        const result = spawnSync("bun", [
          join(web, "node_modules/vite/bin/vite.js"), "build", root, "--config", config, "--logLevel", "warn",
        ], { cwd: web, encoding: "utf8" })
        if (result.error) throw result.error
        expect(result.signal, result.stderr).toBeNull()
        if (warning) {
          expect(result.status, result.stderr).toBeGreaterThan(0)
          expect(result.stderr).toMatch(diagnostic)
          if (source === "rolldown plugin") {
            expect(result.stderr).toContain("PROBE_CODE")
            expect(result.stderr).toContain("probe frame")
          }
          if (location) expect(result.stderr).toContain(location)
        } else {
          expect(result.status, result.stderr).toBe(0)
          expect(result.stderr).toBe("")
          expect(result.stdout).toContain("ordinary warning text")
        }
      }
    } finally {
      await rm(root, { force: true, recursive: true })
    }
  }))
