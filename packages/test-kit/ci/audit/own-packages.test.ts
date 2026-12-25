// What a lockfile states about the folders of our own packages. The command npm ci believes some of it, without a look into the package.json.
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, MEMBER, checkProject, entryOf, lockFileWith, writeFiles, type Entry } from "./audit-checkout.ts"
import { REPAIRED, VERSION, addressOf, digestOf } from "./audit-registry.ts"

const OWN_PACKAGE = `${MEMBER}/package.json`
const LINK_LOCATION = `node_modules/${MEMBER}`
const LINK = { link: true, resolved: MEMBER }
const OWN = { version: VERSION }

// Checks a project whose lockfile is written by hand after npm would have written it.
async function reportAbout(entries: Readonly<Record<string, Entry>>): Promise<string> {
  const { report, status } = await checkProject({}, (root) => { writeFiles(root, { [LOCK_FILE]: lockFileWith("tool", {}, entries) }) })
  expect(status, report).toBe(NOT_CHECKED)
  return report
}

function replaceIn(root: string, file: string, old: string, text: string): void {
  writeFileSync(join(root, file), readFileSync(join(root, file), "utf8").replace(old, () => text))
}

// With one of the two marks of a shrinkwrap npm ci accepts a lockfile without the packages that the folder asks for. With _hasShrinkwrap it takes them from a lockfile in the folder; without one there, and with hasShrinkwrap alone, it installs none of them.
it.each([
  ["_hasShrinkwrap", true], ["bundleDependencies", ["tool"]], ["hasShrinkwrap", true], ["os", ["none"]],
] as const)("an entry of our own that states %s, which its package.json does not, fails", async (field, value) => {
  expect(await reportAbout({ [MEMBER]: { ...OWN, [field]: value } })).toContain(`  ${MEMBER}: the package.json states no ${field}`)
  expect(await reportAbout({ [LINK_LOCATION]: { ...LINK, [field]: value } })).toContain(`  ${LINK_LOCATION}: npm states no ${field}`)
})

// On a computer that does not fit, npm leaves out an optional folder and what it asks for.
it.each(["libc", "os"])("an entry of our own without the field %s of its package.json fails", async (field) => {
  const { report, status } = await checkProject({}, (root) => { writeFiles(root, { [OWN_PACKAGE]: JSON.stringify({ ...OWN, [field]: ["a"] }) }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`  ${MEMBER}: the package.json states ${field} ["a"]`)
})

// For the project itself npm always writes the name.
it("an entry of the project without its name fails", async () => {
  const { report, status } = await checkProject({}, (root) => { replaceIn(root, LOCK_FILE, '"name":"project","workspaces"', '"workspaces"') })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain('the package.json states name "project"')
})

// npm writes the name only for a folder that is called otherwise, and the folder of a checkout can have every name.
it.each([
  ["", PASSED], ['"name":"project",', PASSED], ['"name":"other",', NOT_CHECKED],
] as const)("an example with the project as a dependency and the text %j ends with %i", async (name, expected) => {
  const file = `example/${LOCK_FILE}`
  const example = {
    lockfileVersion: 3, name: "example",
    packages: {
      "": { dependencies: { project: "file:.." }, name: "example" }, "..": {}, "node_modules/project": { link: true, resolved: ".." },
    },
  }
  const { report, status } = await checkProject({
    [file]: JSON.stringify(example),
    [LOCK_FILE]: JSON.stringify({ lockfileVersion: 3, name: "project", packages: { "": {} } }),
    "package.json": JSON.stringify({ name: "project", version: VERSION }),
  }, (root) => { replaceIn(root, file, '"name":"project",', name) })
  expect(status, report).toBe(expected)
  if (expected === NOT_CHECKED) expect(report).toContain('  ..: the package.json states name "project"')
})

it("a package.json that npm cannot read fails, because npm goes on with the entry", async () => {
  const entries = { "node_modules/own": { link: true, resolved: "own" }, own: OWN }
  const { report, status } = await checkProject({ [LOCK_FILE]: lockFileWith("tool", {}, entries) }, (root) => { writeFiles(root, { "own/package.json": "null" }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain("package.json has no fields")
})

// npm expects such a package inside the folder that bundles it, and installs nothing for it.
it.each([[OWN_PACKAGE, MEMBER], ["package.json", "the root project"]])("the package of our own %s that bundles other packages fails", async (file, place) => {
  const { report, status } = await checkProject({ [file]: JSON.stringify({ bundleDependencies: ["tool"], dependencies: { tool: VERSION } }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`  ${place}: it brings other packages with it`)
})

// In the folder of a workspace npm goes up to the project that names it.
it("a workspace with a lockfile of its own fails, because npm does not read it", async () => {
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool"), [`${MEMBER}/${LOCK_FILE}`]: lockFileWith("tool"),
    "package.json": JSON.stringify({ devDependencies: { tool: VERSION }, workspaces: [MEMBER] }),
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`npm does not read the lockfiles of these workspaces: ${MEMBER}`)
})

it("an entry of our own without the name that its folder does not have fails", async () => {
  const { report, status } = await checkProject({}, (root) => { writeFiles(root, { [OWN_PACKAGE]: JSON.stringify({ ...OWN, name: "own" }) }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`  ${MEMBER}: the package.json states name "own"`)
})

// The path of the second folder begins like the one of the first, and is not inside of it.
it("a package in a folder of our own passes", async () => {
  const second = `${MEMBER}-second`
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, {
      [second]: { dependencies: { tool: REPAIRED }, version: VERSION },
      [`${second}/node_modules/tool`]: { integrity: digestOf("tool", REPAIRED), resolved: addressOf("tool", REPAIRED), version: REPAIRED },
      [`node_modules/${second}`]: { link: true, resolved: second },
    }),
  })
  expect(status, report).toBe(PASSED)
})

it.each([MEMBER, "@scope/second-name"])("our own package %s passes as npm writes it", async (name) => {
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, { "node_modules/other": entryOf("other") }).replace(LINK_LOCATION, () => `node_modules/${name}`),
    [OWN_PACKAGE]: JSON.stringify({ ...OWN, dependencies: { other: VERSION }, engines: { node: ">=1" }, name }),
  })
  expect(status, report).toBe(PASSED)
})

// The second folder has no entry, and the third one is inside of another folder of our own.
it.each([
  "tool/node_modules/other", `${MEMBER}/inner/node_modules/other`, "own/inner/node_modules/other", "node_modules/tool/other", "my_node_modules/other",
])("an entry for the folder %s, into which npm installs nothing, fails", async (location) => {
  for (const entry of [entryOf("other"), LINK]) {
    const { report, status } = await checkProject({ [LOCK_FILE]: lockFileWith("tool", {}, { [location]: entry, own: OWN, "own/inner": OWN }) })
    expect(status, report).toBe(NOT_CHECKED)
    expect(`${report}\n`).toContain(`It installs nothing for these entries: ${location}\n`)
  }
})

// The command npm ci installs nothing for a linked folder outside of the project. Two such folders can also be one for npm audit, which works in another folder that can lie less deep.
it("a package inside a linked folder outside of the project fails", async () => {
  const packages = {
    "": { dependencies: { own: "file:../own" }, name: "app" },
    "../own": { dependencies: { other: VERSION }, version: VERSION },
    "../own/node_modules/other": entryOf("other"),
    "node_modules/own": { link: true, resolved: "../own" },
  }
  const { report, status } = await checkProject({ [`app/${LOCK_FILE}`]: JSON.stringify({ lockfileVersion: 3, name: "app", packages }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain("It installs nothing for these entries: ../own/node_modules/other")
})
