import { statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import ts from "typescript"
import manifest from "../../../package.json" with { type: "json" }
import { packageInputs } from "../../../scripts/quality/package-inputs.ts"

export const workspaceRoot = resolve(import.meta.dirname, "../../..")
export const workspaces = packageInputs(workspaceRoot, manifest.workspaces)

const compilerOptions = { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true, resolveJsonModule: true }

export function modulePath(file: string, name: string): string | undefined {
  const entry = workspaces.publicEntry(name)
  if (entry) {
    if (!entry.file || !statSync(join(workspaceRoot, entry.file), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`${file}: ${entry.target.name} does not expose ${name}`)
    }
    return entry.file
  }
  if (name.startsWith("@easter-review-desk/")) throw new Error(`${file}: missing workspace for ${name}`)
  if (name === "./fixture.css") return undefined
  const local = workspaces.localEntry(file, name)
  if (!local && name.startsWith("@/")) throw new Error(`${file}: cannot resolve ${name}`)
  if (!local) return undefined
  const target = join(workspaceRoot, local)
  const resolved = ts.resolveModuleName(target, join(workspaceRoot, file), compilerOptions, ts.sys).resolvedModule
  const asset = resolve(workspaceRoot, dirname(file), target)
  if (resolved === undefined && statSync(asset, { throwIfNoEntry: false })?.isFile()) return relative(workspaceRoot, asset)
  if (resolved === undefined) throw new Error(`${file}: cannot resolve ${name}`)
  return relative(workspaceRoot, resolved.resolvedFileName)
}
