// Loads the parts of the npm on this computer that work out what an installation brings: Arborist, and what it uses.
import { createRequire } from "node:module"
import { isAbsolute, join } from "node:path"
import { ci } from "../config.ts"
import { isRecord } from "./guards.ts"
import { runNpm } from "./npm-program.ts"
import { withEmptyDirectory } from "./program.ts"

// What a package asks for: a package, the versions of it, and whether it comes from the registry. An alias asks for another package, its subSpec.
export interface Source {
  readonly fetchSpec?: unknown
  readonly name?: unknown
  readonly registry?: unknown
  readonly subSpec?: unknown
}

// A package as Arborist keeps it. The first one is the root, and each other one has it as its parent.
export interface NodeOptions {
  readonly integrity?: string
  readonly name?: string
  readonly parent?: object
  readonly path?: string
  readonly pkg: unknown
  readonly resolved?: string
  readonly root?: object
}

export interface Arborist {
  readonly Node: new (options: NodeOptions) => object
  // Works out the entry of a package for a lockfile in a folder.
  readonly Shrinkwrap: { readonly metaFromNode: (node: object, folder: string) => unknown }
  new (options: object): { readonly buildIdealTree: () => Promise<unknown> }
}

export interface Npm {
  readonly Arborist: Arborist
  // Writes the programs of a package in one way.
  readonly normalize: (manifest: unknown) => unknown
  // Reads what a package asks for, by the name and the source.
  readonly parse: (name: string, spec: string) => Source
  // Finds the version in the answer of the registry as npm does, and throws when there is none.
  readonly pick: (answer: unknown, versions: unknown) => unknown
  // Reads the package.json in a folder as an installation does.
  readonly readPackage: (folder: string) => Promise<unknown>
}

export function isArborist(value: unknown): value is Arborist {
  return typeof value === "function" && "Node" in value && typeof value.Node === "function" &&
    "Shrinkwrap" in value && typeof value.Shrinkwrap === "function" &&
    "metaFromNode" in value.Shrinkwrap && typeof value.Shrinkwrap.metaFromNode === "function"
}

export function isParser(value: unknown): value is { readonly resolve: Npm["parse"] } {
  return (typeof value === "function" || isRecord(value)) && "resolve" in value && typeof value.resolve === "function"
}

export function isPackageReader(value: unknown): value is { readonly normalize: Npm["readPackage"] } {
  return (typeof value === "function" || isRecord(value)) && "normalize" in value && typeof value.normalize === "function"
}

export function isNormalizer(value: unknown): value is Npm["normalize"] {
  return typeof value === "function"
}

export function isPicker(value: unknown): value is Npm["pick"] {
  return typeof value === "function"
}

// Finds the npm that the computer has, the same one that an installation runs.
async function findNpm(): Promise<string> {
  const { errors, output } = await withEmptyDirectory(async (directory) => runNpm(directory, ["root", "--global"]))
  const folder = output.trim()
  if (!isAbsolute(folder)) throw new Error(`npm does not say where it is installed. It printed:\n${output}${errors}`)
  return join(folder, "npm")
}

async function loadNpm(): Promise<Npm> {
  const load = createRequire(join(await findNpm(), "package.json"))
  const part = <T>(name: string, valid: (value: unknown) => value is T): T => {
    const value: unknown = load(name)
    if (!valid(value)) throw new Error(`The part ${name} of npm has another form than this check knows.`)
    return value
  }
  const { version } = part("./package.json", isVersioned)
  if (version.localeCompare(ci.audit.oldestNpm, "en", { numeric: true }) < 0) {
    throw new Error(`npm ${version} does not know all options that keep it from fetching repositories. Install npm ${ci.audit.oldestNpm} or a newer one.`)
  }
  return {
    Arborist: part("@npmcli/arborist", isArborist),
    normalize: part("npm-normalize-package-bin", isNormalizer),
    parse: part("npm-package-arg", isParser).resolve,
    pick: part("npm-pick-manifest", isPicker),
    readPackage: async (folder) => part("@npmcli/package-json", isPackageReader).normalize(folder),
  }
}

export function isVersioned(value: unknown): value is { readonly version: string } {
  return isRecord(value) && typeof value.version === "string"
}

let loaded: Promise<Npm> | undefined

// Loaded for the first lockfile and used for all of them.
export async function npmParts(): Promise<Npm> {
  loaded ??= loadNpm()
  return loaded
}
