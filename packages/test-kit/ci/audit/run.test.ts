// The program as the workflow runs it: its exit status and what it asks npm and Bun to do. Fakes stand in for both.
import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { isRecord } from "../../../../.github/scripts/audit/guards.ts"
import { FOUND, NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { ci } from "../../../../.github/scripts/config.ts"
import { LOCK_FILE, createCheckout, runGit, temporaryDirectory, writeFiles } from "./audit-checkout.ts"
import { ADVISORY, TITLE, VULNERABLE } from "./audit-registry.ts"

const scripts = join(import.meta.dirname, "../../../../.github/scripts")
const { vulnerablePackage } = ci.audit

// Keeps its arguments and the names of its variables, and reports the package that is asked about each time.
const logged = `
const { readFileSync, writeFileSync } = require("node:fs")
const args = process.argv.slice(2)
writeFileSync(__filename + "-" + process.pid + ".json", JSON.stringify({ args, variables: Object.keys(process.env) }))`

const fakeNpm = (fields: object) => `#!${process.execPath}
${logged}
if (args[0] === "root") {
  console.log(require("node:path").join(__dirname, "global"))
} else {
  const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"))
  const nodes = Object.keys(packages).filter((key) => packages[key].version === "${vulnerablePackage.version}")
  const control = { fixAvailable: false, name: "${vulnerablePackage.name}", nodes, range: "*", severity: "critical", via: [] }
  const other = { fixAvailable: true, name: "other", nodes: ["other"], range: "*", severity: "low", via: [], ...${JSON.stringify(fields)} }
  console.log(JSON.stringify({ vulnerabilities: { control, other } }))
}
`

const fakeBun = (severity: string) => `#!${process.execPath}
${logged}
const isControl = readFileSync("bun.lock", "utf8").includes("${vulnerablePackage.name}")
const advisory = { severity: isControl ? "critical" : ${JSON.stringify(severity)}, title: "${TITLE}", url: "${ADVISORY}", vulnerable_versions: "*" }
console.log(JSON.stringify({ [isControl ? "${vulnerablePackage.name}" : "${VULNERABLE}"]: [advisory] }))
process.exitCode = isControl || ["high", "critical"].includes(advisory.severity) ? 1 : 0
`

// The files of an npm that installs what the lockfile states. The project of the test asks for nothing.
const npmFiles = (version: string) => ({
  "global/npm/package.json": JSON.stringify({ version }),
  "global/npm/node_modules/@npmcli/arborist/index.js": `
module.exports = class {
  constructor({ packumentCache, ...options }) { require("node:fs").writeFileSync(__dirname + "/options.json", JSON.stringify(options)) }
  async buildIdealTree() { return { inventory: new Map(), meta: { commit() {}, data: { packages: { "": {} } } }, package: {} } }
}
module.exports.Node = class {}
module.exports.Shrinkwrap = class { static metaFromNode() { return {} } }`,
  "global/npm/node_modules/@npmcli/package-json/index.js": "exports.normalize = async () => ({ content: {} })",
  "global/npm/node_modules/npm-normalize-package-bin/index.js": "module.exports = (value) => value",
  "global/npm/node_modules/npm-package-arg/index.js": "exports.resolve = () => ({})",
  "global/npm/node_modules/npm-pick-manifest/index.js": "module.exports = () => {}",
})

interface Call {
  readonly args: readonly string[]
  readonly variables: readonly string[]
}

function isCall(value: unknown): value is Call {
  return isRecord(value) && [value.args, value.variables].every((list) => Array.isArray(list) && list.every((text) => typeof text === "string"))
}

function run({ bun = fakeBun("low"), git, npm = fakeNpm({}), version = ci.audit.oldestNpm }: {
  readonly bun?: string, readonly git?: string, readonly npm?: string, readonly version?: string
}) {
  const root = createCheckout({ [LOCK_FILE]: JSON.stringify({ lockfileVersion: 3, packages: { "": {} } }), "bun.lock": '{"packages":{}}' })
  writeFiles(root, Object.fromEntries(ci.audit.excludedLockFiles.map((file) => [file, "{"])))
  runGit(root, "add", "--all")
  for (const part of ["config.json", "config.ts", "audit"]) cpSync(join(scripts, part), join(root, ".github/scripts", part), { recursive: true })
  const directory = temporaryDirectory()
  const [programs, temporary] = [join(directory, "programs"), join(directory, "temporary")]
  mkdirSync(temporary)
  writeFiles(programs, npmFiles(version))
  for (const [name, text] of Object.entries({ bun, npm, ...git === undefined ? {} : { git } })) writeFileSync(join(programs, name), text, { mode: 0o755 })
  const { status, stderr, stdout } = spawnSync(process.execPath, [join(root, ".github/scripts/audit/run.mts")], {
    cwd: root, encoding: "utf8", env: { ...process.env, npm_config_omit: "dev", PATH: `${programs}${delimiter}${String(process.env.PATH)}`, TMPDIR: temporary },
  })
  const callsOf = (name: string) => readdirSync(programs).filter((file) => file.startsWith(`${name}-`)).map((file) => {
    const call: unknown = JSON.parse(readFileSync(join(programs, file), "utf8"))
    if (!isCall(call)) throw new Error("the fake has kept no call")
    return call
  })
  return { callsOf, left: readdirSync(temporary), output: stdout + stderr, programs, root, status, temporary }
}

it.each([
  ["a high finding of npm", { npm: fakeNpm({ severity: "high" }) }, FOUND],
  ["a critical finding of npm", { npm: fakeNpm({ severity: "critical" }) }, FOUND],
  ["a severity that only begins like a tolerated one", { npm: fakeNpm({ severity: "lowest" }) }, FOUND],
  ["a severity that only ends like a tolerated one", { npm: fakeNpm({ severity: "not low" }) }, FOUND],
  ["a high finding of Bun", { bun: fakeBun("high") }, FOUND],
  ["a moderate finding of both", { bun: fakeBun("moderate"), npm: fakeNpm({ severity: "moderate" }) }, PASSED],
  ["a silent npm and a finding of Bun", { bun: fakeBun("high"), npm: "#!/bin/sh\n" }, NOT_CHECKED],
  ["a silent Bun", { bun: "#!/bin/sh\n" }, NOT_CHECKED],
] as const)("%s decides the exit status", (_, fakes, expected) => {
  const { left, output, status } = run(fakes)
  expect(status, output).toBe(expected)
  expect(left).toEqual([])
  expect(output).toContain(`${String(ci.audit.excludedLockFiles[0])}: SKIPPED`)
})

it("npm and Bun read no settings, ask the registry of npm and install nothing", () => {
  const { callsOf, programs, root, temporary } = run({})
  const npm = callsOf("npm")
  expect(npm.map(({ args }) => args[0]).sort()).toEqual(["audit", "root"])
  for (const { args } of npm) {
    const isAudit = args[0] === "audit"
    expect(args.includes("--package-lock-only")).toBe(isAudit)
    expect(args.includes(`--registry=${ci.audit.registry}`)).toBe(isAudit)
    const inside = args.filter((argument) => argument.includes(`=${temporary}`)).map((argument) => argument.replace(/=.*$/u, ""))
    expect(inside).toEqual([...isAudit ? ["--prefix"] : [], "--userconfig", "--globalconfig", "--cache"])
  }
  const bun = callsOf("bun")
  const common = ["audit", "--json", "--audit-level=high", `--registry=${ci.audit.registry}`]
  expect(bun.map(({ args }) => args.length).sort((first, second) => first - second)).toEqual([common.length, common.length + ci.audit.exceptions.advisories.length])
  for (const { args } of bun) expect([common, [...common, ...ci.audit.exceptions.advisories.map((identifier) => `--ignore=${identifier}`)]]).toContainEqual(args)
  // A system can add variables of its own to a program, so only the harmful one is named.
  for (const { variables } of [...npm, ...bun]) expect(variables).not.toContain("npm_config_omit")
  const options: unknown = JSON.parse(readFileSync(join(programs, "global/npm/node_modules/@npmcli/arborist/options.json"), "utf8"))
  if (!isRecord(options)) throw new Error("the fake has kept no options")
  const { cache, path, ...others } = options
  expect(String(cache).startsWith(temporary)).toBe(true)
  expect(String(path).endsWith(root)).toBe(true)
  expect(others).toEqual({
    allowFile: "none", allowGit: "none", allowRemote: "none", packageLock: true, registry: ci.audit.registry, retry: { retries: 0 }, save: false,
  })
})

it.each([
  [true, "npm audit fix --package-lock-only"],
  [false, "none is known to npm"],
  [{ isSemVerMajor: true, name: "own", version: "2.0.0" }, "install own 2.0.0, which is another major version"],
])("the report says what npm proposes for %j, and which package brings the vulnerability", (fixAvailable, repair) => {
  const { output } = run({ npm: fakeNpm({ fixAvailable, via: ["inner"] }) })
  expect(output).toContain(`    through inner\n    repair: ${repair}\n`)
})

it("an npm that does not say where it is installed fails, with what it printed", () => {
  const { output, status } = run({ npm: "#!/bin/sh\necho broken >&2\n" })
  expect(status, output).toBe(NOT_CHECKED)
  expect(output).toContain("where it is installed. It printed:\nbroken\n")
})

it("an npm that would run the scripts of a repository is not used", () => {
  const { output, status } = run({ version: "11.9.0" })
  expect(status, output).toBe(NOT_CHECKED)
  expect(output).toContain("npm 11.9.0 does not know all options")
})

it("a list of lockfiles from a Git that fails is not used", () => {
  const { callsOf, output, status } = run({ git: "#!/bin/sh\nprintf '100644 package-lock.json\\0'\nexit 1\n" })
  expect(status, output).toBe(NOT_CHECKED)
  expect(output).toContain("Git does not list the files")
  expect([...callsOf("npm"), ...callsOf("bun")]).toEqual([])
})
