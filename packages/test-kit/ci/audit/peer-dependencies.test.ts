// A peer dependency in whose place another package stands. When npm cannot get it, npm keeps the other package without a word.
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, checkProject, entryOf, lockFileWith, type Entry } from "./audit-checkout.ts"
import { REPAIRED, VERSION, VULNERABLE, WITHOUT_LIST, WITH_ONE_VERSION, addressOf } from "./audit-registry.ts"

const PEER = "peer"
type Entries = Readonly<Record<string, Entry>>

// A package that asks for any version of the peer, and a package below it that asks for a certain one. npm keeps the one that the project asks for.
const conflictOf = (fields: Entry): Entries => ({
  "node_modules/outer": { ...entryOf("outer"), dependencies: { inner: VERSION }, peerDependencies: { [PEER]: "*" } },
  "node_modules/outer/node_modules/inner": { ...entryOf("inner"), ...fields },
})

// Checks a project with a package that has another package in the place of its peer dependency.
async function reportAbout(source: string, others: Entries = {}): Promise<string> {
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("third", {}, {
      ...others,
      "node_modules/other": { ...entryOf("other"), peerDependencies: { tool: source } },
      "node_modules/other/node_modules/tool": entryOf("tool"),
    }),
  })
  expect(status, report).toBe(NOT_CHECKED)
  return report
}

// No version of the registry fits the last three, but one can be published.
it.each([
  addressOf(VULNERABLE, VERSION), "github:example/tool", "^9.0.0", "npm:second@^9.0.0", `npm:${WITH_ONE_VERSION}@${REPAIRED}`,
])("the peer dependency %s, which npm cannot get, fails, although npm goes on", async (source) => {
  // With it npm also asks the registry about the package tool, and the registry has the version REPAIRED of it. So only the source is reported.
  const conflict = { ...conflictOf({ peerDependencies: { [PEER]: `npm:tool@${REPAIRED}` } }), [`node_modules/${PEER}`]: entryOf(PEER) }
  for (const report of [await reportAbout(source), await reportAbout(source, conflict)]) {
    expect(report.split("\n").filter((line) => line.includes("npm installs without"))).toEqual([`  npm installs without "${source}" from node_modules/other`])
  }
})

it("a question that the registry does not answer fails, although npm goes on", async () => {
  expect(await reportAbout(`npm:${WITHOUT_LIST}@${VERSION}`)).toMatch(/The registry gave npm no usable answer\..*\/without-list$/mu)
})

it.each([
  ["a tag", { peerDependencies: { [PEER]: "latest" } }],
  ["a version", { peerDependencies: { [PEER]: REPAIRED } }],
  ["an optional one", { peerDependencies: { [PEER]: REPAIRED }, peerDependenciesMeta: { [PEER]: { optional: true } } }],
  ["another package", { peerDependencies: { [PEER]: `npm:tool@${REPAIRED}` } }],
])("a peer dependency on another version passes, as npm installs it: %s", async (_, fields) => {
  const { report, status } = await checkProject({ [LOCK_FILE]: lockFileWith(PEER, {}, conflictOf(fields)) })
  expect(status, report).toBe(PASSED)
})

it("a folder outside of the project passes, because npm asks for nothing in it", async () => {
  const { report, status } = await checkProject({
    "outside/package.json": JSON.stringify({ dependencies: { another: "file:../another", tool: REPAIRED }, peerDependencies: { absent: VERSION } }),
    [`project/${LOCK_FILE}`]: lockFileWith("tool", {}, { "../outside": {}, "node_modules/outside": { link: true, resolved: "../outside" } }),
  })
  expect(status, report).toBe(PASSED)
})
