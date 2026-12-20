import { build } from "vite"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const web = fileURLToPath(new URL("../", import.meta.url))
const output = join(import.meta.dirname, "dist")
await mkdir(output, { recursive: true })

// Each probe uses the product Vite configuration. All clean controls have identical inputs.
await Promise.all(["clean", "rolldown", "circular dependency", "rolldown plugin", "warn", "warnOnce", "chunk size"].map(
  async (source) => {
    const root = await mkdtemp(join(tmpdir(), "web-build-warnings-"))
    try {
      const config = join(root, "vite.config.mts")
      const directive = join(root, "directive.js")
      await symlink(join(web, "node_modules"), join(root, "node_modules"))
      await writeFile(join(root, "index.html"), '<script type="module" src="/entry.js"></script>\n')
      await writeFile(join(root, "entry.js"), `import "./directive.js";\nconsole.log("${"x".repeat(2048)}");\n`)
      const warning = source !== "clean"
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
      const result = spawnSync(process.execPath, [
          join(web, "node_modules/vite/bin/vite.js"), "build", root, "--config", config, "--configLoader", "native", "--logLevel", "warn",
      ], { cwd: web, encoding: "utf8" })
      if (result.error) throw result.error
      const { signal, status, stdout, stderr } = result
      await writeFile(join(output, source + ".json"), JSON.stringify({ source, signal, status, stdout, stderr }))
    } finally {
      await rm(root, { force: true, recursive: true })
    }
  },
))

async function compilerRuntime() {
  const root = await mkdtemp(join(tmpdir(), "compiler-runtime-"))
  try {
    const entry = join(root, "entry.js")
    await writeFile(entry, 'import "./directive.js";\n')
    await writeFile(join(root, "directive.js"), '"use memo";\nconsole.log("directive probe");\n')
    const importer = fileURLToPath(import.meta.resolve("@videojs/react/video"))

    const result: Record<string, string | undefined> = {}
    await build({
      root,
      configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
      build: { write: false, rolldownOptions: { input: entry } },
      plugins: [{
        name: "check-compiler-runtime-resolution",
        async buildStart() {
          const reactRuntime = await this.resolve("react/compiler-runtime", importer)
          const bareRuntime = await this.resolve("react-compiler-runtime", importer)
          const subpath = await this.resolve("react-compiler-runtime/dist/index.js", importer)

          result.reactRuntime = reactRuntime?.id
          result.bareRuntime = bareRuntime?.id
          result.subpath = subpath?.id
        },
      }],
    }).catch((error: unknown) => {
      if (!(error instanceof Error)) throw error
      result.diagnostic = error.message
    })
    await writeFile(join(output, "compiler-runtime.json"), JSON.stringify(result))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

await compilerRuntime()
