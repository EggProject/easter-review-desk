// Sorts the entries of a lockfile of npm, and refuses those for which npm installs nothing.
import type { LockedPackage, Packages } from "./locked-package.ts"
import { refuseAmbiguousPaths } from "./portable-paths.ts"

type List = readonly (readonly [string, LockedPackage])[]

// The entries of the external packages, of the folders of our own packages and of the links to them, and all entries for npm audit.
export interface Entries {
  readonly external: List
  readonly links: List
  readonly own: List
  readonly packages: Packages
}

// The folder that npm installs packages into, also inside a package.
export const PACKAGE_FOLDER = "node_modules/"
// Where npm installs a package: in the project or in a folder of our own, also inside other packages.
const PLACE = /^(?:(.+?)\/)??node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/u

// npm installs packages into the project and into each folder of our own, but not into one that is outside of the project or inside another one: it leaves out those packages, and says nothing.
function isPlace(location: string, own: readonly string[]): boolean {
  const match = PLACE.exec(location)
  const folder = match === null ? location : match[1] ?? ""
  return own.includes(folder) && !folder.startsWith("../") && !own.some((other) => folder.startsWith(`${other}/`))
}

function refuseWrongFolders(locations: readonly string[], own: readonly string[]): void {
  const wrong = locations.filter((location) => !isPlace(location, own))
  if (wrong.length > 0) {
    throw new Error(`npm installs packages only into the folder node_modules of the project and of each folder of our own that is inside the project and not inside another one of them. It installs nothing for these entries: ${wrong.join(", ")}`)
  }
  refuseAmbiguousPaths(locations)
}

// The copy for npm audit lies in another folder, from which a link can lead out of the topmost folder of the computer, and npm audit then fails, so it gets no link.
// Then it would also ask about our own packages, to which these links lead, unless they have no version.
export function sortEntries(packages: Packages): Entries {
  const all = Object.entries(packages)
  const links = all.filter(([, { link }]) => link)
  const entries = all.filter(([, { link }]) => !link)
  const external = entries.filter(([location]) => location.includes(PACKAGE_FOLDER))
  const own = entries.filter(([location]) => !location.includes(PACKAGE_FOLDER))
  refuseWrongFolders([...external, ...links].map(([location]) => location), own.map(([location]) => location))
  const prepared = entries.map(([location, locked]) => [location, location.includes(PACKAGE_FOLDER) ? locked : { ...locked, version: "" }])
  return { external, links, own, packages: Object.fromEntries(prepared) }
}
