// Finds the sources of packages that npm reads in another way on another computer. On Windows npm takes a text with a backslash for a folder, elsewhere for a range of versions; and the root folder and the home folder of each computer have other packages in them.
import { isRecord } from "./guards.ts"
import { edgesIn, installedIn, type Tree } from "./planned-tree.ts"

// A version, a range, a tag, the name of another package, or a folder that is named from the package.json, with the characters that these need. The sign $ refers to another dependency. A sign ~ before a slash or at the end is the home folder.
const SOURCE = /^(?!.*~(?:\/|$))(?:(?:file|npm):)?(?!\/)[\w @$^~<>=|*+./-]*$/u

export function placeOf(location: string): string {
  return ["", "."].includes(location) ? "the root project" : location
}

// Lists the names and the sources in the field overrides. A key names a package and can say which versions of it, a value says what replaces them.
function textsOf(overrides: unknown): string[] {
  if (!isRecord(overrides)) return [typeof overrides === "string" ? overrides : JSON.stringify(overrides)]
  return Object.entries(overrides).flatMap(([name, value]) => [name, ...textsOf(value)])
}

export function findOtherReadings(tree: Tree): string[] {
  // The source of a workspace is the full path that npm works out from the field workspaces.
  const asked = installedIn(tree).flatMap(({ edgesOut }) => edgesIn(edgesOut)).filter(({ type }) => type !== "workspace")
    .flatMap(({ accept = "", from, rawSpec }) => [accept, rawSpec].map((text) => ({ place: placeOf(from.location), text })))
  const replaced = textsOf(tree.package.overrides ?? {}).map((text) => ({ place: "the field overrides", text }))
  const readings = [...asked, ...replaced].filter(({ text }) => !SOURCE.test(text))
    .map(({ place, text }) => `  ${JSON.stringify(text)} from ${place}: another computer can read it in another way`)
  // npm plans with such a path from the package that asks, and links it from the root project.
  const folders = replaced.filter(({ text }) => text.startsWith("file:"))
  return [...new Set(readings), ...folders.map(({ place, text }) => `  "${text}" from ${place}: npm can link another folder`)]
}
