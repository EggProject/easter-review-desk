// A lockfile whose entries do not state what is installed is not taken for one without a vulnerability.
import { expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { FOUND, NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, auditIn, checkProject, createCheckout, entryOf, lockFileWith, type Entry } from "./audit-checkout.ts"
import { CONTAINERS, REPAIRED, VERSION, VULNERABLE, addressOf, digestOf, startRegistry } from "./audit-registry.ts"
import { startServer } from "./fake-server.ts"

const VULNERABLE_ADDRESS = addressOf(VULNERABLE, VERSION)
const OTHER_FORM = "has to have the version 3 and no other fields than name, version,"
const NOT_KNOWN = "the registry answers 404 for this name and version"
const TOOL_ADDRESS = `the registry states resolved "${addressOf("tool", VERSION)}"`
const HIDDEN_NAME = `./${VULNERABLE}`
const HIDDEN_VERSION = `${VERSION}.tgz?ignored=`

// A lockfile whose only package has a changed entry, and the reason why npm audit cannot judge it.
const changed = (name: string, reason: string, tool: string, changes: Entry) => [name, `node_modules/${tool}: ${reason}`, lockFileWith(tool, changes)] as const

const unjudged: readonly (readonly [name: string, reason: string, text: string])[] = [
  ["a lockfile of npm 6", OTHER_FORM, "{}"],
  ["a lockfile that is no JSON", "SyntaxError", "{"],
  ["a lockfile that is no object", OTHER_FORM, "[]"],
  ["a lockfile that npm 6 reads in another way", OTHER_FORM, JSON.stringify({ dependencies: {}, lockfileVersion: 3, packages: {} })],
  ["a lockfile with a field of nobody", OTHER_FORM, JSON.stringify({ lockfileVersion: 3, other: {}, packages: {} })],
  ["a lockfile with an older version", OTHER_FORM, JSON.stringify({ lockfileVersion: 2, packages: {} })],
  ["a lockfile without entries", OTHER_FORM, JSON.stringify({ lockfileVersion: 3 })],
  ["a lockfile with an entry that is no object", OTHER_FORM, JSON.stringify({ lockfileVersion: 3, packages: { "": 1 } })],
  changed("a digest of another package", `the registry states integrity "${digestOf("tool", VERSION)}"`, "tool", { integrity: digestOf(VULNERABLE, VERSION) }),
  changed("a name in other letters", `the registry calls it ${VULNERABLE} ${VERSION}`, "tool", { name: VULNERABLE.toUpperCase(), resolved: VULNERABLE_ADDRESS }),
  changed("a name that the address does not keep", NOT_KNOWN, "tool", { name: HIDDEN_NAME, resolved: addressOf(HIDDEN_NAME, VERSION) }),
  changed("a package with its own lockfile", "the registry states no hasShrinkwrap", "tool", { hasShrinkwrap: 1 }),
  changed("a package with its own lockfile, otherwise spelled", "the registry states no _hasShrinkwrap", "tool", { _hasShrinkwrap: 1 }),
  changed("a tag instead of a version", `the registry calls it ${VULNERABLE} ${REPAIRED}`, VULNERABLE, { resolved: addressOf(VULNERABLE, REPAIRED), version: "latest" }),
  changed("a version that the address does not keep", NOT_KNOWN, VULNERABLE, { resolved: addressOf(VULNERABLE, HIDDEN_VERSION), version: HIDDEN_VERSION }),
  changed("an address of another package", TOOL_ADDRESS, "tool", { resolved: VULNERABLE_ADDRESS }),
  changed("an address of another registry", TOOL_ADDRESS, "tool", { resolved: `https://registry.example/tool/-/tool-${VERSION}.tgz` }),
  changed("an address of another version", `the registry states resolved "${addressOf(VULNERABLE, REPAIRED)}"`, VULNERABLE, { version: REPAIRED }),
  changed("no address", TOOL_ADDRESS, "tool", { resolved: undefined }),
  changed("no digest", "the registry states integrity", "tool", { integrity: undefined }),
  changed("no version", NOT_KNOWN, VULNERABLE, { version: undefined }),
  ...Object.keys(CONTAINERS).map((name) => changed(`the package ${name}`, "it brings other packages with it", name, {})),
]

it.each(unjudged)("%s fails, and not as a finding", async (_, reason, text) => {
  const registry = await startRegistry()
  const { lines, report, status } = await auditIn(createCheckout({ [LOCK_FILE]: text }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(lines[0]).toBe(`${LOCK_FILE}: NOT CHECKED`)
  expect(report).toContain(reason)
  expect(registry.asked).toEqual([])
})

it("a package under another name is found by its own name", async () => {
  const registry = await startRegistry()
  const changes = { integrity: digestOf(VULNERABLE, VERSION), name: VULNERABLE, resolved: VULNERABLE_ADDRESS }
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool", changes) }), registry.address)
  expect(status, report).toBe(FOUND)
})

it("a folder of our own is not taken for the package of the registry with its name", async () => {
  const registry = await startRegistry()
  const others = { [VULNERABLE]: { version: VERSION }, [`node_modules/${VULNERABLE}`]: { link: true, resolved: VULNERABLE } }
  const root = createCheckout({
    [LOCK_FILE]: lockFileWith("tool", {}, others), [`${VULNERABLE}/package.json`]: JSON.stringify({ version: VERSION }),
  })
  const { report, status } = await auditIn(root, registry.address)
  expect(status, report).toBe(PASSED)
})

// The command npm audit asks nothing about a package that a link leads to.
it("a link to a package of the registry fails", async () => {
  const resolved = `node_modules/${VULNERABLE}`
  const { report, status } = await checkProject({ [LOCK_FILE]: lockFileWith(VULNERABLE, {}, { "node_modules/other": { link: true, resolved } }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`Git has no file ${resolved}/package.json`)
})

// Without a package.json that it can read, npm goes on with what the lockfile repeats of it.
it("an unusable package.json beside the lockfile fails", async () => {
  const { report, status } = await checkProject({ "package.json": "{" })
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain("SyntaxError")
})

// About a missing package.json of a linked folder npm says nothing, and about one that it cannot read neither.
it.each([
  ["folder/own", "Git has no file folder/own/package.json"],
  ["own", "The file own/package.json is not JSON: SyntaxError"],
])("the linked folder %s without a usable package.json fails", async (folder, reason) => {
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, { "node_modules/own": { link: true, resolved: folder } }), "own/package.json": "{",
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(reason)
})

it("a project without a dependency passes", async () => {
  const { report, status } = await checkProject({ [LOCK_FILE]: JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "project" } } }) })
  expect(status, report).toBe(PASSED)
})

async function auditAgainst(body: unknown, answered: number) {
  const { address, close } = await startServer(() => ({ body, status: answered }))
  onTestFinished(close)
  return auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool") }), address)
}

it.each([
  ["a refusal", {}, 403],
  ["a text that is no JSON", "<html>", 200],
  ["an answer without the files", { name: "tool", version: VERSION }, 200],
  ["an error of the registry", {}, 503],
  ["no content", null, 200],
  ["no question in time", {}, 408],
  ["too many questions", {}, 429],
])("%s about a package says that the check can run again", async (_, body, answered) => {
  const { report, status } = await auditAgainst(body, answered)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain(`The registry gave no usable answer about tool ${VERSION}. Run the check again.`)
})

it("an answer that the version is none says that npm audit cannot judge it", async () => {
  const { report, status } = await auditAgainst({}, 405)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain("the registry answers 405")
})

it("the registry is asked once about a package that two lockfiles have", async () => {
  const registry = await startRegistry()
  const root = createCheckout({ [LOCK_FILE]: lockFileWith("tool"), [`other/${LOCK_FILE}`]: lockFileWith("tool") })
  const { report, status } = await auditIn(root, registry.address)
  expect(status, report).toBe(PASSED)
  // The program npm asks other questions by itself.
  expect(registry.calls.filter((call) => call.includes("/tool"))).toEqual([`GET /tool/${VERSION}`])
})

// Packages whose folders are one folder, or another one, on macOS or Windows.
it.each([
  ["a name in other letters", "node_modules/TOOL"],
  ["a name with a backslash", String.raw`node_modules/tool\..\other`],
  ["a name with a period at its end", "node_modules/tool."],
])("a package in a folder with %s fails", async (_, location) => {
  const { report, status } = await checkProject({ [LOCK_FILE]: lockFileWith("tool", {}, { [location]: { ...entryOf("tool"), name: "tool" } }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain("Another computer can take these paths for others")
  expect(report).toContain(location)
})
