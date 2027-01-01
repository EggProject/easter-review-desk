import { spawnSync } from "node:child_process"
import { realpathSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { Schema } from "effect"

const web = resolve(fileURLToPath(new URL("../", import.meta.url)))
const workspace = resolve(web, "../..")
const output = join(import.meta.dirname, "dist")
await mkdir(output, { recursive: true })

type Location = readonly [from: string, to: string]

function portablePathLocations(directory: string, portableName: string): Location[] {
  const resolved = resolve(directory)
  const real = realpathSync(resolved)
  const paths = resolved === real ? [resolved] : [resolved, real]
  return paths.flatMap((path): Location[] => [
    [path, portableName],
    [pathToFileURL(path).href, portableName],
  ])
}

const sharedLocations = [
  ...portablePathLocations(web, "<web>"),
  ...portablePathLocations(workspace, "<workspace>"),
  ...portablePathLocations(tmpdir(), "<temp>"),
]

function portableLocationsFor(root: string): Location[] {
  return [...portablePathLocations(root, "<probe>"), ...sharedLocations]
    .sort(([left], [right]) => right.length - left.length)
}

function makePortable(text: string, locations: readonly Location[]): string {
  return locations.reduce((current, [from, to]) => current.replaceAll(from, to), text)
}

// Each probe uses the product Vite configuration. All clean controls have identical inputs.
await Promise.all(["clean", "rolldown", "circular dependency", "rolldown plugin", "warn", "warnOnce", "chunk size"].map(
  async (source) => {
    const root = await mkdtemp(join(tmpdir(), "web-build-warnings-"))
    try {
      const locations = portableLocationsFor(root)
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
          join(web, "node_modules/vite/bin/vite.js"), "build", root, "--config", config, "--logLevel", "warn",
      ], { cwd: web, encoding: "utf8" })
      if (result.error) throw result.error
      const { signal, status, stdout, stderr } = result
      await writeFile(join(output, source + ".json"), JSON.stringify({
        source, signal, status,
        stdout: makePortable(stdout, locations),
        stderr: makePortable(stderr, locations),
      }))
    } finally {
      await rm(root, { force: true, recursive: true })
    }
  },
))

const decodeRuntimeResult = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  reactRuntime: Schema.String, bareRuntime: Schema.String, subpath: Schema.String, diagnostic: Schema.String,
})))

async function compilerRuntime() {
  const root = await mkdtemp(join(tmpdir(), "compiler-runtime-"))
  try {
    const locations = portableLocationsFor(root)
    const entry = join(root, "entry.js")
    const resultFile = join(root, "result.json")
    const runner = join(root, "runner.mjs")
    const importer = fileURLToPath(import.meta.resolve("@videojs/react/video"))
    const viteModule = pathToFileURL(join(web, "node_modules/vite/dist/node/index.js")).href
    await writeFile(entry, 'import "./directive.js";\n')
    await writeFile(join(root, "directive.js"), '"use memo";\nconsole.log("directive probe");\n')
    await writeFile(runner, `import { writeFileSync } from "node:fs"
import { build } from ${JSON.stringify(viteModule)}

const result = {}
try {
  await build({
    root: ${JSON.stringify(root)},
    configFile: ${JSON.stringify(join(web, "vite.config.ts"))},
    build: { write: false, rolldownOptions: { input: ${JSON.stringify(entry)} } },
    plugins: [{
      name: "check-compiler-runtime-resolution",
      async buildStart() {
        const reactRuntime = await this.resolve("react/compiler-runtime", ${JSON.stringify(importer)})
        const bareRuntime = await this.resolve("react-compiler-runtime", ${JSON.stringify(importer)})
        const subpath = await this.resolve("react-compiler-runtime/dist/index.js", ${JSON.stringify(importer)})

        result.reactRuntime = reactRuntime?.id
        result.bareRuntime = bareRuntime?.id
        result.subpath = subpath?.id
      },
    }],
  })
} catch (error) {
  if (!(error instanceof Error)) throw error
  result.diagnostic = error.message
}
writeFileSync(${JSON.stringify(resultFile)}, JSON.stringify(result))
`)
    const child = spawnSync(process.execPath, [runner], { cwd: web, encoding: "utf8" })
    if (child.error) throw new Error(makePortable(child.error.message, locations))
    process.stdout.write(makePortable(child.stdout, locations))
    process.stderr.write(makePortable(child.stderr, locations))
    if (child.status !== 0) throw new Error(makePortable(child.stderr || "compiler runtime probe failed", locations))
    const result = decodeRuntimeResult(makePortable(await readFile(resultFile, "utf8"), locations))
    await writeFile(join(output, "compiler-runtime.json"), JSON.stringify(result))
  } finally {
    await rm(root, { force: true, recursive: true })
  }
}

await compilerRuntime()
