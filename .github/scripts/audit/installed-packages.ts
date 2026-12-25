// Compares a lockfile with what the command npm ci installs. npm itself works it out: it brings Arborist with it, the part that decides what an installation puts where. It is asked here in the same way as by that command, and stops before anything is installed. It gets nothing that does not come from the registry: npm runs the installation scripts of a repository as soon as it reads what the repository contains.
import { readdir, realpath } from "node:fs/promises"
import { isRecord } from "./guards.ts"
import { isPackages, type Packages } from "./locked-package.ts"
import { npmParts, type Npm, type Source } from "./npm-parts.ts"
import { edgesIn, installedIn, isTree, type Tree } from "./planned-tree.ts"
import { withEmptyDirectory } from "./program.ts"
import { findOtherReadings, placeOf } from "./sources.ts"

// The path of a folder outside of the project. Nothing is installed for what it asks for.
const OUTSIDE = /^\.\.(?:\/|$)/u

// What the registry told npm about packages. npm deletes the entry of a question that fails.
class Answers extends Map<string, unknown> {
  readonly failed: string[] = []

  override delete(question: string): boolean {
    this.failed.push(question)
    return super.delete(question)
  }
}

// A setting in this file can change what npm installs.
async function refuseSettings(directory: string): Promise<void> {
  const files = await readdir(directory)
  if (files.includes(".npmrc")) {
    throw new Error("The folder has the file .npmrc. A setting in it can change what npm installs, so none is allowed.")
  }
}

// When npm cannot get a package, its error names what is asked for, unless the message says it, and the folder of the package that asks.
function explain(failure: unknown): Error {
  const { message, package: asked = "", requiredBy } = isRecord(failure) ? failure : { message: failure }
  const reason = requiredBy === undefined
    ? `npm cannot work out what it installs: ${String(message)}`
    : `npm cannot get what ${placeOf(String(requiredBy))} asks for. When the registry did not answer, run the check again. The cause: ${String(message)} ${String(asked)}`
  return new Error(reason, { cause: failure })
}

async function buildTree(arborist: InstanceType<Npm["Arborist"]>): Promise<Tree> {
  const tree = await arborist.buildIdealTree().catch((error: unknown) => { throw explain(error) })
  if (!isTree(tree)) throw new Error("npm describes an installation in another form than this check knows.")
  return tree
}

// Each entry of the lockfile states what the registry states, so any two of these fields that differ belong to two packages; the report shows all of them. The folders of our own packages are not described: npm reads their package.json, and not what the lockfile repeats of it.
function describe(location: string, packages: Packages): string {
  if (!Object.hasOwn(packages, location)) return "nothing"
  const { integrity, link, name, resolved, version } = packages[location] ?? {}
  return location.includes("node_modules/") ? JSON.stringify({ integrity, link, name, resolved, version }) : "a folder"
}

// Compares the lockfile with what npm installs, and says what asks for the package.
function compare(tree: Tree, packages: Packages): string[] {
  tree.meta.commit()
  const { data } = tree.meta
  if (!isRecord(data) || !isPackages(data.packages)) throw new Error("npm writes a lockfile in another form than this check knows.")
  const installed = data.packages
  const nodes = new Map(installedIn(tree).map((node) => [node.location, node]))
  return Object.keys({ ...packages, ...installed }).flatMap((location) => {
    const [locked, other] = [describe(location, packages), describe(location, installed)]
    if (locked === other) return []
    const node = nodes.get(location)
    const causes = node === undefined ? [] : edgesIn(node.edgesIn).map(({ from, spec }) => `"${spec}" from ${placeOf(from.location)}`)
    return [[`  ${location}: the lockfile has ${locked}, and npm installs ${other}`, ...causes].join(", because of ")]
  })
}

// Says whether the next installation can get what npm did not get now: from outside of the registry, or when a version that fits is published. Without an answer npm has not asked, because each question that failed is an error before.
function isDoubtful({ fetchSpec, name, registry }: Source, answers: readonly unknown[], pick: Npm["pick"]): boolean {
  if (registry !== true) return true
  const answer = answers.find((other) => isRecord(other) && other.name === name)
  if (answer === undefined) return false
  try {
    pick(answer, fetchSpec)
    return false
  } catch {
    return true
  }
}

// Finds what a package asks for and does not have, although npm goes on without a word. This happens when another package stands in the place of a peer dependency.
function findDoubts(tree: Tree, answers: readonly unknown[], { parse, pick }: Npm): string[] {
  const doubts = installedIn(tree).flatMap(({ edgesOut }) => edgesIn(edgesOut)).filter(({ from, name, spec, valid }) => {
    const source = parse(name, spec)
    return !valid && !OUTSIDE.test(from.location) && isDoubtful(isRecord(source.subSpec) ? source.subSpec : source, answers, pick)
  })
  return doubts.map(({ from, spec }) => `  npm installs without "${spec}" from ${placeOf(from.location)}`)
}

// npm goes on without an optional package, and without a word when another package stands in the place of a peer dependency; the next installation can get both.
function refuseFailures(tree: Tree, failed: readonly string[]): void {
  const failure = installedIn(tree).flatMap(({ errors }) => errors).find(Boolean)
  if (failure !== undefined) throw explain(failure)
  if (failed.length > 0) throw new Error(`The registry gave npm no usable answer. Run the check again. The questions: ${failed.join(", ")}`)
}

// Finds the packages that npm installs from elsewhere than their entries in the lockfile state.
export async function findReplacedPackages(directory: string, packages: Packages, registry: string): Promise<string[]> {
  await refuseSettings(directory)
  const npm = await npmParts()
  const answers = new Answers()
  return withEmptyDirectory(async (cache) => {
    const tree = await buildTree(new npm.Arborist({
      allowFile: "none", allowGit: "none", allowRemote: "none",
      cache,
      packageLock: true,
      packumentCache: answers,
      path: await realpath(directory),
      registry,
      retry: { retries: 0 },
      save: false,
    }))
    refuseFailures(tree, answers.failed)
    return [...findOtherReadings(tree), ...compare(tree, packages), ...findDoubts(tree, [...answers.values()], npm)]
  })
}
