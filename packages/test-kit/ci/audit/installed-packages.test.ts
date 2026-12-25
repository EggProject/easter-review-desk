// A lockfile is refused when npm installs something else from it than it states, although each of its entries is right.
import { symlinkSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, MEMBER, auditIn, checkProject, createCheckout, entryOf, lockFileWith, type Files } from "./audit-checkout.ts"
import { VERSION, VULNERABLE, addressOf, startRegistry } from "./audit-registry.ts"

const VULNERABLE_ADDRESS = addressOf(VULNERABLE, VERSION)
const LINK = { link: true, resolved: MEMBER }
const ROOT = "the root project"

// Checks a project from which npm installs something else for the package tool than the lockfile has.
async function expectReplaced(files: Files, source: string): Promise<void> {
  const { report, status } = await checkProject(files)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toMatch(/^ {2}\S*node_modules\/tool: the lockfile has .*, and npm installs /mu)
  expect(report).toContain(`, because of "${source}" from ${ROOT}`)
}

// Checks a project whose package tool npm would fetch from outside of the registry.
async function expectNotFetched(files: Files, place: string, kind = "remote"): Promise<void> {
  const { report, status } = await checkProject(files)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain(`npm cannot get what ${place} asks for.`)
  expect(report).toContain(`Fetching packages of type "${kind}" have been disabled tool@`)
}

// The name of the first archive looks like a version. For a repository with a commit npm runs the installation scripts in it.
it.each([
  [VULNERABLE_ADDRESS, "remote"], [`${VERSION}-a.tgz`, "file"], ["file:tool.tgz", "file"], ["git+file:///repository", "git"],
  ["github:example/tool#0123456789abcdef0123456789abcdef01234567", "git"],
])("a dependency on %s fails, and is not fetched", async (source, kind) => {
  await expectNotFetched({ "package.json": JSON.stringify({ dependencies: { tool: source } }) }, ROOT, kind)
})

it("a dependency on a folder fails, when the lockfile has a package of the registry", async () => {
  await expectReplaced({ "package.json": JSON.stringify({ dependencies: { tool: `./${MEMBER}` } }) }, `./${MEMBER}`)
})

// The version of a tag stands in no lockfile, so npm asks the registry instead of taking the linked folder.
it.each(["latest", "npm:tool@latest"])("the tag %s for a package that the lockfile has as a link fails", async (tag) => {
  const files = { [LOCK_FILE]: lockFileWith("other", {}, { "node_modules/tool": LINK }), "package.json": JSON.stringify({ dependencies: { tool: tag } }) }
  await expectReplaced(files, tag)
})

it.each([
  "dependencies", "devDependencies", "optionalDependencies", "peerDependencies",
])("the field %s of the package.json of the project and of a linked folder is read", async (field) => {
  const text = JSON.stringify({ [field]: { tool: VULNERABLE_ADDRESS }, name: MEMBER })
  await expectNotFetched({ "package.json": text }, ROOT)
  await expectNotFetched({ [`${MEMBER}/package.json`]: text }, MEMBER)
})

it("what an entry of the lockfile and the field overrides ask for is read", async () => {
  const dependent = "node_modules/other"
  const lockFile = (source: string) => lockFileWith("tool", {}, { [dependent]: { ...entryOf("other"), dependencies: { tool: source } } })
  await expectNotFetched({ [LOCK_FILE]: lockFile(VULNERABLE_ADDRESS) }, dependent)
  const project = { dependencies: { other: VERSION }, overrides: { tool: VULNERABLE_ADDRESS } }
  await expectNotFetched({ [LOCK_FILE]: lockFile(VERSION), "package.json": JSON.stringify(project) }, dependent)
})

it.each(["own", "folder/own"])("the package.json of the linked folder %s is read", async (folder) => {
  await expectNotFetched({
    [LOCK_FILE]: lockFileWith("tool", {}, { [folder]: entryOf("own"), "node_modules/own": { link: true, resolved: folder } }),
    [`${folder}/package.json`]: JSON.stringify({ dependencies: { tool: VULNERABLE_ADDRESS } }),
  }, folder)
})

it("an optional dependency that npm cannot get fails, because it can get it later", async () => {
  const { report, status } = await checkProject({
    "package.json": JSON.stringify({ devDependencies: { tool: VERSION }, optionalDependencies: { other: "^9.0.0" } }),
  })
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain(`npm cannot get what ${ROOT} asks for.`)
  expect(report).toContain("No matching version found for other@^9.0.0.")
})

it.each([
  ["a package that nobody asks for", { "package.json": "{}" }, ["node_modules/tool: the lockfile has {", "and npm installs nothing"]],
  ["a package that the lockfile does not have", { "package.json": JSON.stringify({ dependencies: { other: VERSION, tool: VERSION } }) },
    ["node_modules/other: the lockfile has nothing, and npm installs {"]],
  ["a separator of Windows", { [LOCK_FILE]: lockFileWith("tool", {}, { "node_modules\\other": entryOf("other") }) },
    [String.raw`Git has no file node_modules\other/package.json`]],
] as const)("a lockfile with %s fails", async (_, files, reasons) => {
  const { report, status } = await checkProject(files)
  expect(status).toBe(NOT_CHECKED)
  for (const reason of reasons) expect(report).toContain(reason)
})

it("versions, other names, tags, ranges and linked folders pass", async () => {
  const dependencies = {
    alias: "npm:@scope/tool@1.0.0", file: `file:${MEMBER}`, folder: `./${MEMBER}/`, range: ">=1.0.0 <2 || ^3.0.0", tag: "latest", tool: VERSION,
  }
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, {
      "node_modules/alias": { name: "@scope/tool", ...entryOf("@scope/tool") }, "node_modules/file": LINK, "node_modules/folder": LINK,
      "node_modules/range": entryOf("range"), "node_modules/tag": entryOf("tag"),
    }),
    "package.json": JSON.stringify({ dependencies, overrides: { tool: "$tool" }, workspaces: [MEMBER] }),
  })
  expect(status, report).toBe(PASSED)
})

it("a project behind a link passes, although npm names its folder in another way", async () => {
  const registry = await startRegistry()
  const root = createCheckout({ [`project/${LOCK_FILE}`]: lockFileWith("tool") })
  symlinkSync(root, join(root, "link"))
  const { report, status } = await auditIn(join(root, "link"), registry.address)
  expect(status, report).toBe(PASSED)
})

it("a project with settings of npm fails, also behind a link that leads nowhere", async () => {
  const written = await checkProject({ ".npmrc": "omit=dev" })
  const linked = await checkProject({}, (root) => { symlinkSync("nowhere", join(root, ".npmrc")) })
  for (const { report, status } of [written, linked]) {
    expect(status).toBe(NOT_CHECKED)
    expect(report).toContain("The folder has the file .npmrc.")
  }
})

it("a project that npm refuses fails", async () => {
  const { report, status } = await checkProject({
    "package.json": JSON.stringify({ dependencies: { tool: VERSION }, overrides: { tool: VULNERABLE_ADDRESS } }),
  })
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain("npm cannot work out what it installs: Override for tool@1.0.0 conflicts with direct dependency")
})
