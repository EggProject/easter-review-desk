import { posix } from "node:path"
import { ci } from "../config.ts"

// The names of the files that decide what is installed.
const { bunLockFiles, npmLockFiles, uncheckedLockFiles } = ci.audit
const PACKAGE_FILES = new Set([...bunLockFiles, ...npmLockFiles, ...uncheckedLockFiles, "package.json", ".npmrc", ".gitattributes"])
// The characters that every file system takes for themselves, apart from the case of the letters, and a name that does not end with a period.
// Which other characters a file system takes for the same differs, so no list of our own could name them all.
const PORTABLE_PATH = /^(?:[\w.@()[\]+-]*[\w@()[\]+-](?:\/|$))+$/u

// Another computer, such as one with macOS or Windows, can take such a path for the one of another file, and installs something else.
function findAmbiguousPaths(files: readonly string[]): string[] {
  const folders = files.flatMap((file) => [...file.matchAll(/\//gu)].map(({ index }) => file.slice(0, index)))
  const spellings = new Map<string, string[]>()
  for (const path of new Set([...files, ...folders])) {
    const key = path.toLowerCase()
    spellings.set(key, [...spellings.get(key) ?? [], path])
  }
  const unclear = files.filter((file) => {
    const name = posix.basename(file)
    const isMisspelled = PACKAGE_FILES.has(name.toLowerCase()) && !PACKAGE_FILES.has(name)
    return isMisspelled || !PORTABLE_PATH.test(file)
  })
  return [...unclear, ...[...spellings.values()].filter((paths) => paths.length > 1).flat()]
}

export function refuseAmbiguousPaths(paths: readonly string[]): void {
  const found = findAmbiguousPaths(paths)
  if (found.length > 0) throw new Error(`Another computer can take these paths for others: ${found.join(", ")}`)
}
