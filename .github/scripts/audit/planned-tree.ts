// The form in which Arborist, a part of npm, says what an installation brings.
import { isCollection, isOptionalString, isRecord, type Collection } from "./guards.ts"

// What a package asks for: who asks, for which name and which source, whether it gets it, the source that the package.json states when the field overrides replaces it, another source that the package accepts, and the field that asks.
export interface Edge {
  readonly accept?: string | undefined
  readonly from: { readonly location: string }
  readonly name: string
  readonly rawSpec: string
  readonly spec: string
  readonly type: string
  readonly valid: boolean
}

// A package that npm installs, what asks for it, and what it asks for. The errors say why npm cannot get it: npm goes on without an optional package.
export interface Installed {
  readonly edgesIn: Collection
  readonly edgesOut: Collection
  readonly errors: readonly unknown[]
  readonly location: string
}

// Everything that npm installs, and the lockfile that it would write for it.
export interface Tree {
  readonly inventory: Collection
  readonly meta: { readonly commit: () => unknown, readonly data: unknown }
  readonly package: Readonly<Record<string, unknown>>
}

export function isEdge(value: unknown): value is Edge {
  return isRecord(value) && isRecord(value.from) && typeof value.from.location === "string" && isOptionalString(value.accept) &&
    [value.name, value.rawSpec, value.spec, value.type].every((text) => typeof text === "string") && typeof value.valid === "boolean"
}

export function isInstalled(value: unknown): value is Installed {
  return isRecord(value) && isCollection(value.edgesIn) && isCollection(value.edgesOut) && Array.isArray(value.errors) && typeof value.location === "string"
}

export function isTree(value: unknown): value is Tree {
  return isRecord(value) && isCollection(value.inventory) && isRecord(value.package) &&
    isRecord(value.meta) && typeof value.meta.commit === "function" && "data" in value.meta
}

function listOf<T>(collection: Collection, valid: (value: unknown) => value is T): T[] {
  const values = [...collection.values()]
  if (!values.every(valid)) throw new Error("npm describes an installation in another form than this check knows.")
  return values
}

export function installedIn({ inventory }: Pick<Tree, "inventory">): Installed[] {
  return listOf(inventory, isInstalled)
}

export function edgesIn(edges: Collection): Edge[] {
  return listOf(edges, isEdge)
}
