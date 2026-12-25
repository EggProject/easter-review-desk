// Reads a lockfile of npm and compares its entries with the registry: npm audit judges what an entry states, and the installation can bring something else.
import { dirname } from "node:path"
import { differencesOf } from "./entries.ts"
import { isRecord } from "./guards.ts"
import { findReplacedPackages } from "./installed-packages.ts"
import { PACKAGE_FOLDER, sortEntries } from "./lock-entries.ts"
import { isPackages, type LockedPackage, type Packages } from "./locked-package.ts"
import { npmParts } from "./npm-parts.ts"
import { findOwnDifferences, readOwnPackages } from "./own-packages.ts"
import type { Registry } from "./registry.ts"
import type { Checkout } from "./tracked-files.ts"

// The number of the external packages, and the content for npm audit.
export interface NpmLock {
  readonly content: Readonly<Record<string, unknown>> & { readonly packages: Packages }
  readonly length: number
}

// The version of the lockfile that npm writes since npm 9, and its fields. The older versions also have the field dependencies, which npm 6 reads and a newer one does not.
const VERSION = 3
const FIELDS = ["name", "version", "lockfileVersion", "requires", "packages"]

function readPackages(content: unknown): { readonly content: Readonly<Record<string, unknown>>, readonly packages: Packages } {
  if (!isRecord(content) || content.lockfileVersion !== VERSION || !isPackages(content.packages) || Object.keys(content).some((field) => !FIELDS.includes(field))) {
    throw new Error(`The lockfile has to have the version ${VERSION} and no other fields than ${FIELDS.join(", ")}, and each package in it is an entry as npm writes it. Another version of npm reads other fields.`)
  }
  return { content, packages: content.packages }
}

// npm audit asks about the name and the version that the entry states, while the installation takes the package from the cache by the digest in the field integrity, or else from the address in the field resolved. So the entry has to state what the registry states.
async function objectionsTo(location: string, locked: LockedPackage, registry: Registry): Promise<string[]> {
  const folder = location.split(PACKAGE_FOLDER).at(-1) ?? ""
  const { name = folder } = locked
  const { manifest, status } = await registry.ask(name, String(locked.version))
  const reasons = manifest === undefined
    ? [`the registry answers ${status} for this name and version`]
    : differencesOf({ folder, locked, name }, manifest, await npmParts())
  return reasons.map((reason) => `  ${location}: ${reason}`)
}

// Makes sure that npm audit can judge the lockfile.
export async function readNpmLock(file: string, checkout: Checkout, registry: Registry): Promise<NpmLock> {
  const { content, packages } = readPackages(await checkout.readJson(file))
  const [directory, entries] = [dirname(file), sortEntries(packages)]
  await readOwnPackages(directory, entries, checkout)
  const [own, ...external] = await Promise.all([
    findOwnDifferences(directory, entries),
    ...entries.external.map(async ([location, locked]) => objectionsTo(location, locked, registry)),
  ])
  const objections = [...external.flat(), ...own]
  // npm gives up at an entry that makes no sense, and does not name it.
  const lines = objections.length > 0 ? objections : await findReplacedPackages(directory, packages, registry.address)
  if (lines.length > 0) throw new Error(`npm audit cannot judge these packages:\n${lines.join("\n")}`)
  return { content: { ...content, packages: entries.packages }, length: entries.external.length }
}
