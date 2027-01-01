import { spawnSync } from "node:child_process"
import { realpathSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import type { Plugin } from "vite"
import { Schema } from "effect"

const web = resolve(fileURLToPath(new URL("../", import.meta.url)))
const workspace = resolve(web, "../..")
const testDirectory = resolve(fileURLToPath(new URL("./", import.meta.url)))
const output = join(testDirectory, "dist")
const prebuildFile = fileURLToPath(import.meta.url)

const buildWarningsProbePrefix = "web-build-warnings-"
const compilerRuntimeProbePrefix = "compiler-runtime-"
const compilerRuntimeProbeFlag = "--compiler-runtime-probe"

type Location = readonly [from: string, to: string]

function pathForms(directory: string): string[] {
  const resolved = resolve(directory)
  const real = realpathSync(resolved)
  const paths = resolved === real ? [resolved] : [resolved, real]
  return paths.flatMap((path) => [path, pathToFileURL(path).href])
}

function portablePathLocations(directory: string, portableName: string): Location[] {
  return pathForms(directory).map((path): Location => [path, portableName])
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

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

const machinePathPatterns = [workspace, web, testDirectory, tmpdir()]
  .flatMap(pathForms)
  .map((fragment) => new RegExp(
    `(?<![A-Za-z0-9._-])${escapeRegularExpression(fragment)}(?![A-Za-z0-9._-])`,
  ))
const probeDirectoryPattern = new RegExp(
  `(?<![A-Za-z0-9_-])` +
    `(?:${escapeRegularExpression(buildWarningsProbePrefix)}|${escapeRegularExpression(compilerRuntimeProbePrefix)})` +
    `[A-Za-z0-9_-]{6,}(?![A-Za-z0-9_-])`,
)

export function containsMachinePath(text: string): boolean {
  return machinePathPatterns.some((pattern) => pattern.test(text)) || probeDirectoryPattern.test(text)
}

const ansiSequencePattern = `(?:${String.fromCharCode(27)}\\[[0-9;]*m)*`
const viteTimestampPattern = new RegExp(
  `(^|\\n)(${ansiSequencePattern})\\d{1,2}[:.]\\d{1,2}[:.]\\d{1,2}` +
    `(?:[^\\S\\r\\n]*[A-Za-z.]{1,4}){0,2}` +
    `(?=${ansiSequencePattern}[^\\S\\r\\n]?${ansiSequencePattern}\\[vite\\])`,
  "g",
)
const viteBuildFailureDurationPattern =
  /(Build failed in )(?:[0-9]+(?:\.[0-9]+)?(?:ms|s)|[0-9]+m(?: [0-9]+s)?)/g
const viteTemporaryConfigPattern = /(vite\.config\.[cm]?[jt]s)\.timestamp-\d+-[0-9a-f]+(\.[cm]?[jt]s)/g

function normalizeVolatileViteText(text: string): string {
  return text
    .replace(viteBuildFailureDurationPattern, "$1<duration>")
    .replace(viteTemporaryConfigPattern, "$1.timestamp-<random>$2")
    .replace(viteTimestampPattern, "$1$2<time>")
}

function makePortable(text: string, locations: readonly Location[]): string {
  const replaced = locations.reduce((current, [from, to]) => current.replaceAll(from, to), text)
  return normalizeVolatileViteText(replaced)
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
  const root = await mkdtemp(join(tmpdir(), compilerRuntimeProbePrefix))
  try {
    const locations = portableLocationsFor(root)
    const entry = join(root, "entry.js")
    const resultFile = join(root, "result.json")
    await writeFile(entry, 'import "./directive.js";\n')
    await writeFile(join(root, "directive.js"), '"use memo";\nconsole.log("directive probe");\n')
    const child = spawnSync(
      process.execPath,
      [prebuildFile, compilerRuntimeProbeFlag, root, resultFile],
      { cwd: web, encoding: "utf8" },
    )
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

async function buildWarnings() {
  // Each probe uses the product Vite configuration. All clean controls have identical inputs.
  await Promise.all(["clean", "rolldown", "circular dependency", "rolldown plugin", "warn", "warnOnce", "chunk size"].map(
    async (source) => {
      const root = await mkdtemp(join(tmpdir(), buildWarningsProbePrefix))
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
}

async function runPrebuild() {
  await mkdir(output, { recursive: true })
  await buildWarnings()
  await compilerRuntime()
}

function isMainModule(): boolean {
  const invoked = process.argv[1]
  if (invoked === undefined) return false
  try {
    return realpathSync(resolve(invoked)) === realpathSync(prebuildFile)
  } catch {
    return resolve(invoked) === prebuildFile
  }
}

const probeArguments = process.argv.slice(2)
if (probeArguments[0] === compilerRuntimeProbeFlag) {
  const probeRoot = probeArguments[1]
  const probeResultFile = probeArguments[2]
  if (probeRoot === undefined || probeResultFile === undefined) {
    throw new Error("The compiler runtime probe needs a root directory and a result file")
  }
  await runCompilerRuntimeProbe(probeRoot, probeResultFile)
} else if (isMainModule()) {
  await runPrebuild()
}
