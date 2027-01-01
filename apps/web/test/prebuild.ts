import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type { Plugin } from "vite"
import { Schema } from "effect"
import {
  buildWarningsProbePrefix,
  compilerRuntimeProbePrefix,
  makePortable,
  makePortableError,
  portableLocationsFor,
  portableSharedLocations,
} from "./portable-diagnostics.ts"

const web = resolve(fileURLToPath(new URL("../", import.meta.url)))
const testDirectory = resolve(fileURLToPath(new URL("./", import.meta.url)))
const output = join(testDirectory, "dist")
const prebuildFile = fileURLToPath(import.meta.url)

const compilerRuntimeProbeFlag = "--compiler-runtime-probe"

async function createProbeDirectory(prefix: string): Promise<string> {
  try {
    return await mkdtemp(join(tmpdir(), prefix))
  } catch {
    throw new Error("The probe directory could not be created")
  }
}

type CompilerRuntimeProbeResult = {
  reactRuntime?: string
  bareRuntime?: string
  subpath?: string
  diagnostic?: string
}

async function runCompilerRuntimeProbe(root: string, resultFile: string): Promise<void> {
  const entry = join(root, "entry.js")
  const importer = fileURLToPath(import.meta.resolve("@videojs/react/video"))
  const { build } = await import("vite")
  const result: CompilerRuntimeProbeResult = {}
  const runtimeResolutionPlugin: Plugin = {
    name: "check-compiler-runtime-resolution",
    async buildStart() {
      const reactRuntime = await this.resolve("react/compiler-runtime", importer)
      const bareRuntime = await this.resolve("react-compiler-runtime", importer)
      const subpath = await this.resolve("react-compiler-runtime/dist/index.js", importer)
      result.reactRuntime = reactRuntime?.id
      result.bareRuntime = bareRuntime?.id
      result.subpath = subpath?.id
    },
  }
  try {
    await build({
      root,
      configFile: join(web, "vite.config.ts"),
      build: { write: false, rolldownOptions: { input: entry } },
      plugins: [runtimeResolutionPlugin],
    })
  } catch (error) {
    if (!(error instanceof Error)) throw error
    result.diagnostic = error.message
  }
  await writeFile(resultFile, JSON.stringify(result))
}

const decodeRuntimeResult = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  reactRuntime: Schema.String, bareRuntime: Schema.String, subpath: Schema.String, diagnostic: Schema.String,
})))

async function compilerRuntime() {
  const root = await createProbeDirectory(compilerRuntimeProbePrefix)
  const locations = portableLocationsFor(root)
  try {
    const entry = join(root, "entry.js")
    const resultFile = join(root, "result.json")
    await writeFile(entry, 'import "./directive.js";\n')
    await writeFile(join(root, "directive.js"), '"use memo";\nconsole.log("directive probe");\n')
    const child = spawnSync(
      process.execPath,
      [prebuildFile, compilerRuntimeProbeFlag, root, resultFile],
      { cwd: web, encoding: "utf8" },
    )
    if (child.error) throw child.error
    process.stdout.write(makePortable(child.stdout, locations))
    process.stderr.write(makePortable(child.stderr, locations))
    if (child.status !== 0) throw new Error(child.stderr || "compiler runtime probe failed")
    const result = decodeRuntimeResult(makePortable(await readFile(resultFile, "utf8"), locations))
    await writeFile(join(output, "compiler-runtime.json"), JSON.stringify(result))
  } catch (error) {
    throw makePortableError(error, locations)
  } finally {
    await rm(root, { force: true, recursive: true }).catch((error: unknown) => {
      throw makePortableError(error, locations)
    })
  }
}

async function buildWarnings() {
  // Each probe uses the product Vite configuration. All clean controls have identical inputs.
  await Promise.all(["clean", "rolldown", "circular dependency", "rolldown plugin", "warn", "warnOnce", "chunk size"].map(
    async (source) => {
      const root = await createProbeDirectory(buildWarningsProbePrefix)
      const locations = portableLocationsFor(root)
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
            join(web, "node_modules/vite/bin/vite.js"), "build", root, "--config", config, "--logLevel", "warn",
        ], { cwd: web, encoding: "utf8" })
        if (result.error) throw result.error
        const { signal, status, stdout, stderr } = result
        await writeFile(join(output, source + ".json"), JSON.stringify({
          source, signal, status,
          stdout: makePortable(stdout, locations),
          stderr: makePortable(stderr, locations),
        }))
      } catch (error) {
        throw makePortableError(error, locations)
      } finally {
        await rm(root, { force: true, recursive: true }).catch((error: unknown) => {
          throw makePortableError(error, locations)
        })
      }
    },
  ))
}

async function runPrebuild() {
  await mkdir(output, { recursive: true })
  await buildWarnings()
  await compilerRuntime()
}

const probeArguments = process.argv.slice(2)

try {
  if (probeArguments[0] === compilerRuntimeProbeFlag) {
    const probeRoot = probeArguments[1]
    const probeResultFile = probeArguments[2]
    if (probeRoot === undefined || probeResultFile === undefined) {
      throw new Error("The compiler runtime probe needs a root directory and a result file")
    }
    try {
      await runCompilerRuntimeProbe(probeRoot, probeResultFile)
    } catch (error) {
      throw makePortableError(error, portableLocationsFor(probeRoot))
    }
  } else {
    await runPrebuild()
  }
} catch (error) {
  const failure = makePortableError(error, portableSharedLocations())
  process.stderr.write(`${failure.message}\n`)
  process.exitCode = 1
}
