import { readFile } from "node:fs/promises"
import { dirname, join, posix, relative } from "node:path"
import { ci } from "../config.ts"
import { refuseChangingAttributes } from "./attributes.ts"
import { refuseAmbiguousPaths } from "./portable-paths.ts"
import { runProgram } from "./program.ts"

export type ReadJson = (file: string) => Promise<unknown>

export interface Checkout {
  // The paths of the lockfiles relative to the checkout, and their folders with absolute paths.
  readonly lockFiles: readonly string[]
  readonly lockFolders: readonly string[]
  // Both take an absolute path, and refuse a file that Git does not have as a file.
  readonly readText: (file: string) => Promise<string>
  readonly readJson: ReadJson
}

const { bunLockFiles, npmLockFiles, uncheckedLockFiles } = ci.audit
const LOCK_FILES = [...npmLockFiles, ...bunLockFiles, ...uncheckedLockFiles]
const RECORD = /^(\d+) ([^]+)$/u
// A symbolic link has another mode: Git for Windows can write it as a text with the path that it leads to, and this path can lead to nothing on another computer.
const REGULAR_FILE = /^100(?:644|755)$/u
const SUBMODULE = "160000"

function refuse(reason: string, files: readonly string[]): void {
  if (files.length > 0) throw new Error(`${reason}: ${files.join(", ")}`)
}

async function listModes(root: string): Promise<ReadonlyMap<string, string>> {
  const { errors, output, status } = await runProgram("git", ["ls-files", "-z", "--format=%(objectmode) %(path)"], { directory: root })
  if (status !== 0) throw new Error(`Git does not list the files: ${errors}`)
  return new Map(output.split("\0").filter(Boolean).map((record) => {
    const [, mode = "", file = ""] = RECORD.exec(record) ?? []
    return [file, mode]
  }))
}

// Makes sure that Git gives every computer the same files, and that the lockfiles name all packages.
async function refuseDifferences(root: string, modes: ReadonlyMap<string, string>): Promise<void> {
  const files = [...modes.keys()]
  refuseAmbiguousPaths(files)
  refuse("Git has only the address of these repositories, so their lockfiles are not checked",
    files.filter((file) => modes.get(file) === SUBMODULE))
  // The command npm ci keeps a package that Git has in the folder of a linked package.
  refuse("No lockfile names what Git has in the folders of npm",
    files.filter((file) => file.toLowerCase().split("/").includes("node_modules")))
  await refuseChangingAttributes(root, files.filter((file) => [...LOCK_FILES, "package.json"].includes(posix.basename(file))))
}

export async function openCheckout(root: string): Promise<Checkout> {
  const modes = await listModes(root)
  await refuseDifferences(root, modes)
  const lockFiles = [...modes.keys()].filter((file) => LOCK_FILES.includes(posix.basename(file)))
  if (lockFiles.length === 0) throw new Error("Git tracks no lockfile.")
  const readText = async (file: string) => {
    const path = relative(root, file)
    if (!REGULAR_FILE.test(modes.get(path) ?? "")) {
      throw new Error(`Git has no file ${path}, or a symbolic link stands in its path. Another computer can find something else there.`)
    }
    return readFile(file, "utf8")
  }
  return {
    lockFiles,
    lockFolders: lockFiles.map((file) => dirname(join(root, file))),
    readText,
    readJson: async (file) => {
      const text = await readText(file)
      try {
        const content: unknown = JSON.parse(text)
        return content
      } catch (error) {
        throw new Error(`The file ${relative(root, file)} is not JSON: ${String(error)}`, { cause: error })
      }
    },
  }
}
