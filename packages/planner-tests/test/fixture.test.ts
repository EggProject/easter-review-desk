import { isRecord, isString } from "@easter-review-desk/browser-harness/guards"
import { planner } from "../../../.github/scripts/config.ts"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { run, stringEntries, workspaceRoot, withFixtureEffect } from "../src/fixture.ts"

function workspaceVersions(value: unknown): ReadonlyArray<[string, string]> {
  return stringEntries(value).filter(([, version]) => version.startsWith("workspace:"))
}

it.effect("passes a fixture path and a spaced argument to Node without a shell", () =>
  withFixtureEffect(fixture => {
    const file = "sample folder/read argument.cjs"
    fixture.write(file, "process.stdout.write(process.argv[2])")
    const result = run("node", [join(fixture.root, file), "two words"], fixture.root)
    expect(result).toEqual({ status: 0, stdout: "two words", stderr: "" })
    expect(() => run("bash", ["--version"], fixture.root)).toThrow("Unsupported fixture program")
  }))

function readWorkspaces(root: string): string[] {
  const parsed: unknown = JSON.parse(readFileSync(join(root, planner.manifest), "utf8"))
  if (!isRecord(parsed) || !Array.isArray(parsed.workspaces)) {
    throw new Error(`${root}: no workspace list in the root manifest`)
  }
  return parsed.workspaces.filter(isString)
}

interface ManifestFacts {
  readonly name: string
  readonly scripts: readonly string[]
  readonly dependencies: ReadonlyArray<[string, string]>
  readonly devDependencies: ReadonlyArray<[string, string]>
}

function readManifestFacts(path: string): ManifestFacts {
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"))
  if (!isRecord(parsed) || typeof parsed.name !== "string" || !isRecord(parsed.scripts)) {
    throw new Error(`${path}: no package name or scripts in the manifest`)
  }
  return {
    name: parsed.name,
    scripts: Object.keys(parsed.scripts).toSorted((left, right) => left.localeCompare(right)),
    dependencies: workspaceVersions(parsed.dependencies),
    devDependencies: workspaceVersions(parsed.devDependencies),
  }
}

it.effect("builds the fixture workspaces and their manifests from the real repository", () =>
  withFixtureEffect((fixture) => {
    const workspaces = readWorkspaces(workspaceRoot)

    expect(readWorkspaces(fixture.root)).toEqual(workspaces)

    for (const path of workspaces) {
      const real = readManifestFacts(join(workspaceRoot, path, planner.manifest))
      const built = readManifestFacts(join(fixture.root, path, planner.manifest))
      expect(built.name, path).toBe(real.name)
      expect(built.scripts, path).toEqual(real.scripts)
      expect(built.dependencies, path).toEqual(real.dependencies)
      expect(built.devDependencies, path).toEqual(real.devDependencies)
    }
  }))
