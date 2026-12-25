// A path that another computer can take for the path of another file, and a file of npm that is not the same on every computer.
import { spawnSync } from "node:child_process"
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, MEMBER, auditIn, checkProject, createCheckout, lockFileWith, runGit, writeFiles } from "./audit-checkout.ts"
import { VERSION, startRegistry } from "./audit-registry.ts"

const UNUSED_REGISTRY = "http://127.0.0.1/"

// Makes Git track an entry that is not on the disk, where another spelling of its path can stand for the same file.
function checkoutTracking(...files: readonly string[]): string {
  const root = createCheckout({ [LOCK_FILE]: lockFileWith("tool") })
  const { stdout } = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: root, encoding: "utf8", input: "" })
  for (const file of files) runGit(root, "update-index", "--add", "--cacheinfo", `100644,${stdout.trim()},${file}`)
  return root
}

// For macOS the long s is an s, the sign of the unit kelvin is a k, and the two spellings of the sharp s are the same. Windows leaves out a period and a space at the end of a name, reads a colon and a backslash as signs of its own, and gives a long name a short one with a tilde.
it.each([
  "folder/NPM-SHRINKWRAP.JSON", "folder/Package.json", "Bun.lock", "Yarn.lock", ".GitAttributes", "npm-\u{17F}hrinkwrap.json", "folder/pac\u{212A}age.json", ".NPMRC",
  "stra\u{DF}e/file", "stra\u{1E9E}e/file", "folder./file", "folder/package.json.", "folder/package.json ", " package.json",
  "folder/package.json:stream", String.raw`folder\package.json`, "folder/PACKAG~1.JSO",
])("the path %j, which another computer can take for another one, fails", async (name) => {
  const report = await auditIn(checkoutTracking(name), UNUSED_REGISTRY).then(() => "", String)
  expect(report.endsWith(`can take these paths for others: ${name}`), report).toBe(true)
})

it("two paths that differ only in the case of letters fail", async () => {
  await expect(auditIn(checkoutTracking("folder/first", "Folder/second"), UNUSED_REGISTRY)).rejects.toThrow(/for others: Folder, folder$/u)
})

it("a path that every computer reads as itself passes", async () => {
  const registry = await startRegistry()
  const { report, status } = await auditIn(checkoutTracking("app/@slot/(group)/[...id]/A-b_c+1.test.tsx"), registry.address)
  expect(status, report).toBe(PASSED)
})

// For a package.json that npm cannot read it takes what the lockfile states, and says nothing. The target of a symbolic link can be missing on another computer, and Git for Windows can write the link as a text.
it.each([
  ["a folder that is a link", `${MEMBER}/package.json`, `mv ${MEMBER} honest && ln -s honest ${MEMBER} && git add --all`],
  ["a lockfile that is a link", LOCK_FILE, `mv ${LOCK_FILE} honest && ln -s honest ${LOCK_FILE} && git add --all`],
  ["a package.json beside the lockfile that is a link", "package.json", "mv package.json honest && ln -s honest package.json && git add --all"],
  ["a package.json of a folder that is a link", `${MEMBER}/package.json`,
    `mv ${MEMBER}/package.json honest && ln -s ../honest ${MEMBER}/package.json && git add --all`],
  ["a package.json that Git does not track", `${MEMBER}/package.json`, `git rm --cached --quiet ${MEMBER}/package.json`],
])("%s fails", async (_, file, script) => {
  const { report, status } = await checkProject({}, (root) => {
    const { status: ended, stderr } = spawnSync("sh", ["-c", script], { cwd: root, encoding: "utf8" })
    expect(ended, stderr).toBe(0)
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`Git has no file ${file}, or a symbolic link`)
})

it("a file that can be executed is a file", async () => {
  const { report, status } = await checkProject({}, (root) => { runGit(root, "update-index", "--chmod=+x", `${MEMBER}/package.json`) })
  expect(status, report).toBe(PASSED)
})

// The command npm ci does not empty the folder of a linked package. What Git has there is used, and no lockfile names it.
it.each([
  "node_modules/tool/index.js", "member/node_modules/tool/package.json", "member/Node_Modules/tool/index.js",
])("the file %s in a folder of npm fails", async (name) => {
  const report = await auditIn(checkoutTracking(name), UNUSED_REGISTRY).then(() => "", String)
  expect(report.endsWith(`what Git has in the folders of npm: ${name}`), report).toBe(true)
})

it("a submodule fails, because its lockfiles are not in this repository", async () => {
  const root = checkoutTracking()
  runGit(root, "update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},other`)
  await expect(auditIn(root, UNUSED_REGISTRY)).rejects.toThrow(/so their lockfiles are not checked: other$/u)
})

it("a checkout without a lockfile fails, and so does a folder without Git", async () => {
  await expect(auditIn(createCheckout({ "package.json": "{}" }), UNUSED_REGISTRY)).rejects.toThrow("Git tracks no lockfile")
  await expect(auditIn("/", UNUSED_REGISTRY)).rejects.toThrow("Git does not list the files")
})

// The name in other letters is the path of a folder, but Git has no such folder. The computers that ignore the case of the letters find one.
it.each([
  ["a folder in other letters", ["MEMBER"], "Git has no file MEMBER/package.json"],
  ["a folder outside", ["../member"], "so another computer can find other folders: ../member"],
  ["a list in an object", { packages: [MEMBER] }, 'so another computer can find other folders: {"packages":["member"]}'],
  ["a pattern", [MEMBER, "mem*"], "so another computer can find other folders: mem*"],
  ["a pattern with a path that Git can have", ["[member]"], "so another computer can find other folders: [member]"],
  ["an exception", [MEMBER, "!other"], "so another computer can find other folders: !other"],
])("a workspace that is %s fails", async (_, workspaces, reason) => {
  const { report, status } = await checkProject({ "package.json": JSON.stringify({ devDependencies: { tool: VERSION }, workspaces }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(reason)
})

it("a pattern in the lockfile fails", async () => {
  const { report, status } = await checkProject({}, (root) => { writeFiles(root, { [LOCK_FILE]: lockFileWith("tool").replace(`["${MEMBER}"]`, '["mem*"]') }) })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`the package.json states workspaces ["${MEMBER}"]`)
})

it("an entry for a folder that Git does not have fails, although no link leads to it", async () => {
  const { report, status } = await checkProject({ [`${MEMBER}/other/package.json`]: "{}" }, (root) => {
    writeFiles(root, { [LOCK_FILE]: lockFileWith("tool", {}, { [`${MEMBER}/OTHER`]: { name: "other", version: VERSION } }) })
  })
  expect(status, report).toBe(NOT_CHECKED)
  expect(report).toContain(`Git has no file ${MEMBER}/OTHER/package.json`)
})

it("a workspace in a folder of another folder passes", async () => {
  const folder = "area/second-tool.1"
  const { report, status } = await checkProject({
    [LOCK_FILE]: lockFileWith("tool", {}, { [folder]: { version: VERSION }, "node_modules/second-tool.1": { link: true, resolved: folder } }),
    [`${folder}/package.json`]: "{}",
    "package.json": JSON.stringify({ devDependencies: { tool: VERSION }, workspaces: [MEMBER, folder] }),
  })
  expect(status, report).toBe(PASSED)
})
