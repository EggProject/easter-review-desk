// A text that says where a package comes from, and that another computer reads in another way.
import { realpathSync } from "node:fs"
import { homedir } from "node:os"
import { join, relative } from "node:path"
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, MEMBER, checkProject, entryOf, fit, lockFileWith, writeFiles } from "./audit-checkout.ts"
import { VERSION } from "./audit-registry.ts"

// On Windows this is a folder. Elsewhere it is a range of versions, in which npm leaves out what it does not understand.
const FOLDER_OF_WINDOWS = String.raw`1.0.0 x\..\member`
const ROOT = "the root project"
const OVERRIDES = "the field overrides"
const OTHER_NAME = `other@${FOLDER_OF_WINDOWS}`

const refusal = (source: string, place: string) => `${JSON.stringify(source)} from ${place}: another computer can read it in another way`

it.each([
  ["a dependency", { devDependencies: { tool: FOLDER_OF_WINDOWS } }, FOLDER_OF_WINDOWS, ROOT],
  ["a value of overrides", { devDependencies: { tool: VERSION }, overrides: { other: { ".": FOLDER_OF_WINDOWS } } }, FOLDER_OF_WINDOWS, OVERRIDES],
  ["a name in overrides", { devDependencies: { tool: VERSION }, overrides: { [OTHER_NAME]: VERSION } }, OTHER_NAME, OVERRIDES],
  ["another accepted source", { acceptDependencies: { tool: FOLDER_OF_WINDOWS }, devDependencies: { tool: VERSION } }, FOLDER_OF_WINDOWS, ROOT],
])("%s that Windows takes for a folder fails", async (_, project, source, place) => {
  const { report, status } = await checkProject({ "package.json": JSON.stringify(project) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(refusal(source, place))
})

it("a source of a linked folder and of an entry of the lockfile is read", async () => {
  const dependencies = { tool: FOLDER_OF_WINDOWS }
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, { "node_modules/other": { ...entryOf("other"), dependencies } }),
    [`${MEMBER}/package.json`]: JSON.stringify({ dependencies }),
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(refusal(FOLDER_OF_WINDOWS, MEMBER))
  expect(report).toContain(refusal(FOLDER_OF_WINDOWS, "node_modules/other"))
})

it("a source that the field overrides replaces is read", async () => {
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, { "node_modules/other": { ...entryOf("other"), dependencies: { tool: FOLDER_OF_WINDOWS } } }),
    "package.json": JSON.stringify({ dependencies: { other: VERSION }, overrides: { tool: VERSION }, workspaces: [MEMBER] }),
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(refusal(FOLDER_OF_WINDOWS, "node_modules/other"))
})

it("a path with file: in the field overrides fails, because npm links another folder than it plans", async () => {
  const source = `file:${MEMBER}`
  const project = { devDependencies: { tool: VERSION }, overrides: { tool: { other: source } }, workspaces: [MEMBER] }
  const { report, status } = await checkProject({ "package.json": JSON.stringify(project) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`"${source}" from ${OVERRIDES}: npm can link another folder`)
})

const fromHome = (folder: string) => `~/${relative(realpathSync(homedir()), folder)}`

// Names the folder of our second package in ways that hold for one computer only.
it.each([
  ["the folder of a drive", () => `c:${MEMBER}`],
  ["the home folder", fromHome],
  ["the home folder, as a file", (folder: string) => `file:${fromHome(folder)}`],
  ["the home folder, behind a period", (folder: string) => `./${fromHome(folder)}`],
  ["the root folder", (folder: string) => folder],
  ["the root folder, as a file", (folder: string) => `file:${folder}`],
] as const)("a folder that is named from %s fails", async (_, sourceOf) => {
  const lockFile = lockFileWith("tool", {}, { "node_modules/own": { link: true, resolved: MEMBER } })
  let source = ""
  const { report, status } = await checkProject({ [LOCK_FILE]: lockFile }, (root) => {
    source = sourceOf(join(realpathSync(root), MEMBER))
    const project = { dependencies: { own: source }, devDependencies: { tool: VERSION } }
    writeFiles(root, fit(LOCK_FILE, { [LOCK_FILE]: lockFile, "package.json": JSON.stringify(project) }))
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(refusal(source, ROOT))
})

it.each([
  "", "*", "1.x || >=0.9.0-rc.1+build <2", "0.9.0 - 2.0.0", "~1.0", "=v1.0.0", "latest", "npm:tool@^1.0.0",
])("the honest source %j passes", async (source) => {
  const project = { devDependencies: { tool: source }, overrides: { "@scope/other@^1": { ".": "2.0.0" }, other: "$tool" }, workspaces: [MEMBER] }
  const { report, status } = await checkProject({ "package.json": JSON.stringify(project) })
  expect(status, report).toBe(PASSED)
})
