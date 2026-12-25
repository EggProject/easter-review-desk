// Judges what a lockfile states about the folders of our own packages. The registry does not know them, so their package.json decides.
import { resolve } from "node:path"
import { linkDifferencesOf, ownDifferencesOf } from "./entries.ts"
import { isRecord } from "./guards.ts"
import type { Entries } from "./lock-entries.ts"
import { npmParts } from "./npm-parts.ts"
import { placeOf } from "./sources.ts"
import type { Checkout } from "./tracked-files.ts"

// The path of a folder without a sign that a pattern has.
const FOLDER = /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/u

// Which folders a pattern fits depends on the computer: npm ignores the case of the letters on macOS and Windows, and finds folders that Git does not have. So only the path of a folder is allowed.
function workspacesOf({ workspaces = [] }: Readonly<Record<string, unknown>>): string[] {
  const values: readonly unknown[] = Array.isArray(workspaces) ? workspaces : [workspaces]
  const names = values.map((name) => typeof name === "string" ? name : JSON.stringify(name))
  const others = names.filter((name) => !FOLDER.test(name))
  if (others.length > 0) {
    throw new Error(`These workspaces are not the path of a folder, such as packages/plugin, so another computer can find other folders: ${others.join(", ")}`)
  }
  return names
}

// Makes sure that the package.json of each of our own packages can be read. For a missing one npm takes what the lockfile states, and says nothing.
export async function readOwnPackages(directory: string, { links, own }: Pick<Entries, "links" | "own">, { lockFolders, readJson }: Checkout): Promise<void> {
  const read = async (location: string) => {
    const file = resolve(directory, location, "package.json")
    const project = await readJson(file)
    if (!isRecord(project)) throw new Error(`The file ${file} has no fields.`)
    return project
  }
  const folders = workspacesOf(await read(""))
  const unread = folders.filter((folder) => lockFolders.includes(resolve(directory, folder)))
  if (unread.length > 0) throw new Error(`npm does not read the lockfiles of these workspaces: ${unread.join(", ")}`)
  // npm reads the package.json of each folder that a link leads to, whatever the path of the folder is. It also keeps the entry of a folder to which no link leads.
  const locations = new Set([...links.map(([, { resolved = "" }]) => resolved), ...own.map(([location]) => location), ...folders])
  await Promise.all([...locations].map(read))
}

// Compares the entries of our own packages, and of the links to them, with what npm writes.
export async function findOwnDifferences(directory: string, { links, own }: Pick<Entries, "links" | "own">): Promise<string[]> {
  const npm = await npmParts()
  const folders = await Promise.all(own.map(async ([location, locked]) => {
    const reasons = await ownDifferencesOf({ directory, folder: resolve(directory, location), locked }, npm)
    return reasons.map((reason) => `  ${placeOf(location)}: ${reason}`)
  }))
  return [...folders.flat(), ...links.flatMap(([location, locked]) => linkDifferencesOf(locked).map((reason) => `  ${location}: ${reason}`))]
}
