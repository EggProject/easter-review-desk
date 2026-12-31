import { readFileSync } from "node:fs"
import { join } from "node:path"
import { isRecord } from "@easter-review-desk/browser-harness/guards"
import { planner } from "../../../.github/scripts/config.ts"
import { workspaceRoot } from "./planner-tests.ts"

interface PackageDefinition {
  readonly name: string
  readonly path: string
  readonly scripts: readonly string[]
  readonly dependencies: Readonly<Record<string, string>>
  readonly devDependencies: Readonly<Record<string, string>>
}

export function isStringEntry(entry: [string, unknown]): entry is [string, string] {
  return typeof entry[1] === "string"
}

export function stringEntries(value: unknown): ReadonlyArray<[string, string]> {
  if (!isRecord(value)) {
    return []
  }
  return Object.entries(value).filter(isStringEntry)
}

function workspaceVersions(value: unknown): Record<string, string> {
  return Object.fromEntries(stringEntries(value).filter(([, version]) => version.startsWith("workspace:")))
}

interface RootManifest {
  readonly workspaces: readonly string[]
  readonly packageManager: string
}

function readRootManifest(): RootManifest {
  const parsed: unknown = JSON.parse(readFileSync(join(workspaceRoot, planner.manifest), "utf8"))
  if (
    !isRecord(parsed) ||
    !Array.isArray(parsed.workspaces) ||
    !parsed.workspaces.every((entry) => typeof entry === "string") ||
    typeof parsed.packageManager !== "string"
  ) {
    throw new Error("the root manifest has no workspace list or package manager")
  }
  return { workspaces: parsed.workspaces, packageManager: parsed.packageManager }
}

function readPackageDefinition(path: string): PackageDefinition {
  const parsed: unknown = JSON.parse(readFileSync(join(workspaceRoot, path, planner.manifest), "utf8"))
  if (!isRecord(parsed) || typeof parsed.name !== "string" || !isRecord(parsed.scripts)) {
    throw new Error(`${path}: the manifest has no package name or scripts`)
  }
  return {
    name: parsed.name,
    path,
    scripts: Object.keys(parsed.scripts),
    dependencies: workspaceVersions(parsed.dependencies),
    devDependencies: workspaceVersions(parsed.devDependencies),
  }
}

export const rootManifest = readRootManifest()

export const packages: readonly PackageDefinition[] = rootManifest.workspaces.map(readPackageDefinition)

export const fixtureWorkspaces: readonly string[] = packages.map((definition) => definition.path)

export function manifestFor(definition: PackageDefinition): unknown {
  return {
    name: definition.name,
    private: true,
    scripts: Object.fromEntries(
      definition.scripts.map((script) => [script, `echo ${script} ${definition.name}`]),
    ),
    ...(Object.keys(definition.dependencies).length > 0 ? { dependencies: definition.dependencies } : {}),
    ...(Object.keys(definition.devDependencies).length > 0
      ? { devDependencies: definition.devDependencies }
      : {}),
  }
}
