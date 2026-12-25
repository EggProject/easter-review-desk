// An attribute of Git fails only when it can change the content of a package.json or of a lockfile.
import { expect, it } from "@effect/vitest"
import { refuseChangingAttributes } from "../../../../.github/scripts/audit/attributes.ts"
import { LOCK_FILE, auditIn, createCheckout, lockFileWith, runGit, writeFiles, type Files } from "./audit-checkout.ts"

const DECIDING = [LOCK_FILE, "folder/package.json"]

// Git applies the attributes when it adds a file, so they come afterwards.
function checkoutWith(files: Files): string {
  const root = createCheckout({ [LOCK_FILE]: lockFileWith("tool"), "folder/package.json": "{}" })
  writeFiles(root, files)
  runGit(root, "add", ...Object.keys(files))
  return root
}

it.each([
  ["a filter", { ".gitattributes": "*.json filter=other" }, `folder/package.json (filter: other)`],
  ["a filter without a name", { ".gitattributes": "package.json filter" }, "folder/package.json (filter: set)"],
  ["an identifier", { ".gitattributes": "*.json ident" }, `${LOCK_FILE} (ident: set)`],
  ["an encoding", { ".gitattributes": "*.json working-tree-encoding=UTF-16" }, `${LOCK_FILE} (working-tree-encoding: UTF-16)`],
  ["a macro", { ".gitattributes": "[attr]changed filter=other\n*.json changed" }, "folder/package.json (filter: other)"],
  ["a file in a subfolder", { "folder/.gitattributes": "package.json ident" }, "folder/package.json (ident: set)"],
  ["a file in a subfolder that overrides the one above", { ".gitattributes": "* -ident", "folder/.gitattributes": "* ident" }, "folder/package.json (ident: set)"],
  ["a lockfile of another program", { "yarn.lock": "", ".gitattributes": "yarn.lock filter=other" }, "yarn.lock (filter: other)"],
])("%s for a file that decides what is installed fails", async (_, files, reason) => {
  const report = await auditIn(checkoutWith(files), "http://127.0.0.1/").then(() => "", String)
  expect(report).toContain("An attribute of Git can change the content of these files on another computer: ")
  expect(report).toContain(reason)
})

it.each([
  ["the ends of the lines", { ".gitattributes": "* text=auto eol=lf\n*.json text eol=crlf" }],
  ["another file", { ".gitattributes": "*.zip filter=lfs diff=lfs merge=lfs -text\n*.svg ident\n*.ps1 working-tree-encoding=UTF-16" }],
  ["nothing, because a later line takes it back", { ".gitattributes": "* filter=other ident\n*.json -filter !ident" }],
  ["a comparison", { ".gitattributes": "*.json diff=other merge=union export-ignore" }],
])("an attribute for %s passes", async (_, files) => {
  await expect(refuseChangingAttributes(checkoutWith(files), DECIDING)).resolves.toBeUndefined()
})

it("a file with attributes that Git does not track decides nothing", async () => {
  const root = checkoutWith({ "folder/other.txt": "" })
  writeFiles(root, { ".gitattributes": "* ident" })
  await expect(refuseChangingAttributes(root, DECIDING)).resolves.toBeUndefined()
})

it("a folder without Git fails, because nobody states the attributes", async () => {
  await expect(refuseChangingAttributes("/", DECIDING)).rejects.toThrow("Git does not state the attributes of the files")
})
