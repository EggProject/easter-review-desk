// Compares an entry of a lockfile with what npm writes for the same package. The command npm ci believes the entry: it installs no package that the entry marks for another system, and none that the entry says another package brings with it.
import { relative } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { isRecord } from "./guards.ts"
import type { LockedPackage } from "./locked-package.ts"
import type { Npm } from "./npm-parts.ts"
import type { Manifest } from "./registry.ts"

type Fields = Readonly<Record<string, unknown>>

// The fields that decide nothing about the installed files. The first ones say why the package is there: npm works them out again from what the packages ask for, and the registry does not know them. The others are texts for people; the registry can change one later, and some versions of npm do not write it.
const NOTES = new Set(["dev", "devOptional", "extraneous", "optional", "peer", "deprecated", "funding", "license"])
// The folder of the project in which npm works out an entry of the registry.
const ROOT = "/"
const BRINGS_PACKAGES = "it brings other packages with it"

// Such packages are installed whatever the lockfile of the project says about them. The registry sends the field in one of two spellings, as its author wrote it.
function bringsPackages(content: Fields): boolean {
  const bundled = content.bundleDependencies ?? content.bundledDependencies ?? []
  const hasBundled = bundled === true || (typeof bundled === "object" && Object.keys(bundled).length > 0) || typeof bundled === "string"
  return hasBundled || Boolean(content._hasShrinkwrap)
}

function compareFields(locked: Fields, expected: Fields, source: string): string[] {
  return Object.keys({ ...expected, ...locked })
    .filter((field) => !NOTES.has(field) && !isDeepStrictEqual(locked[field], expected[field]))
    .map((field) => `${source} states ${expected[field] === undefined ? `no ${field}` : `${field} ${JSON.stringify(expected[field])}`}`)
}

function writtenBy({ Shrinkwrap }: Npm["Arborist"], node: object, folder: string): Fields {
  const entry = Shrinkwrap.metaFromNode(node, folder)
  if (!isRecord(entry)) throw new Error("npm writes no entry for a package.")
  return entry
}

// Finds the differences that let npm install something else than npm audit asks about.
export function differencesOf(
  { folder, locked, name }: { readonly folder: string, readonly locked: LockedPackage, readonly name: string },
  manifest: Manifest,
  { Arborist, normalize }: Pick<Npm, "Arborist" | "normalize">,
): string[] {
  if (manifest.name !== name || manifest.version !== locked.version) return [`the registry calls it ${manifest.name} ${manifest.version}`]
  if (bringsPackages(manifest)) return [BRINGS_PACKAGES]
  const { integrity, tarball: resolved } = manifest.dist
  const node = new Arborist.Node({
    name: folder, parent: new Arborist.Node({ path: ROOT, pkg: {} }), pkg: normalize(manifest), resolved,
    ...integrity === undefined ? {} : { integrity },
  })
  const expected = writtenBy(Arborist, node, ROOT)
  // The kind of the C library that a package needs. An older npm does not write it, and then installs the package on every system.
  return compareFields({ libc: expected.libc, ...locked }, expected, "the registry")
}

// Compares the entry of a folder of our own with its package.json. The command npm ci believes marks in the entry that no package.json has: with one of them it installs nothing that the package asks for, and says nothing.
export async function ownDifferencesOf(
  { directory, folder, locked }: { readonly directory: string, readonly folder: string, readonly locked: LockedPackage },
  { Arborist, readPackage }: Pick<Npm, "Arborist" | "readPackage">,
): Promise<string[]> {
  const project = await readPackage(folder)
  if (!isRecord(project) || !isRecord(project.content)) throw new Error(`npm cannot read the package.json of ${folder}.`)
  const { content } = project
  if (bringsPackages(content)) return [BRINGS_PACKAGES]
  // For the project itself npm always writes the name, for another folder only when the folder has a different one.
  const root = folder === directory ? {} : { root: new Arborist.Node({ path: directory, pkg: {} }) }
  const expected = writtenBy(Arborist, new Arborist.Node({ path: folder, pkg: content, ...root }), directory)
  // A folder that contains the project can have another name on another computer, so the entry can state the name of the package or not.
  const isAbove = folder !== directory && !relative(folder, directory).startsWith("..")
  const name = isAbove ? { name: content.name } : {}
  return compareFields({ ...name, ...locked }, { ...expected, ...name }, "the package.json")
}

// Compares the entry of a link with the only fields that npm writes for it.
export function linkDifferencesOf(locked: LockedPackage): string[] {
  return compareFields(locked, { link: true, resolved: locked.resolved }, "npm")
}
