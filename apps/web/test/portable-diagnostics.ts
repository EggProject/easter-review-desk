import { realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { relative, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { Schema } from "effect"

export const buildWarningsProbePrefix = "web-build-warnings-"
export const compilerRuntimeProbePrefix = "compiler-runtime-"

type PortableLocation = readonly [machineText: string, portableText: string]

function repositoryDirectories() {
  const testDirectory = resolve(fileURLToPath(new URL("./", import.meta.url)))
  const web = resolve(testDirectory, "..")
  const workspace = resolve(web, "../..")
  return { web, workspace }
}

function resolvedDirectoryForms(directory: string): string[] {
  const resolved = resolve(directory)
  const real = realpathSync(resolved)
  return resolved === real ? [resolved] : [resolved, real]
}

function fileURLForms(directory: string): string[] {
  return resolvedDirectoryForms(directory).flatMap((path) => [path, pathToFileURL(path).href])
}

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

const probeDirectoryPattern = new RegExp(
  `(?:${escapeRegularExpression(buildWarningsProbePrefix)}|${escapeRegularExpression(compilerRuntimeProbePrefix)})` +
    `[A-Za-z0-9_-]{6,}`,
)

function isUsableLocationSource(source: string): boolean {
  if (source.length === 0) return false
  const segments = source.split(/[\\/]+/).filter((segment) => segment.length > 0)
  if (segments.length === 0) return false
  if (!segments.some((segment) => !/^\.+$/.test(segment))) return false
  return source.includes("/") || source.includes("\\") || probeDirectoryPattern.test(source)
}

function portablePathLocations(directory: string, portableName: string): PortableLocation[] {
  return fileURLForms(directory).map((machineText): PortableLocation => [machineText, portableName])
}

function relativeProbeLocations(probeRoot: string): PortableLocation[] {
  const { web } = repositoryDirectories()
  const workingDirectoryForms = resolvedDirectoryForms(web)
  const probeRootForms = resolvedDirectoryForms(probeRoot)
  const locations: PortableLocation[] = []
  for (const workingDirectory of workingDirectoryForms) {
    for (const probeDirectory of probeRootForms) {
      const relativePath = relative(workingDirectory, probeDirectory)
      if (!probeDirectoryPattern.test(relativePath)) continue
      locations.push([relativePath, "<probe>"])
    }
  }
  return locations
}

export function portableSharedLocations(): PortableLocation[] {
  const { web, workspace } = repositoryDirectories()
  return [
    ...portablePathLocations(web, "<web>"),
    ...portablePathLocations(workspace, "<workspace>"),
    ...portablePathLocations(tmpdir(), "<temp>"),
  ]
}

export function portableLocationsFor(probeRoot: string): PortableLocation[] {
  return [
    ...portablePathLocations(probeRoot, "<probe>"),
    ...relativeProbeLocations(probeRoot),
    ...portableSharedLocations(),
  ]
}

function orderedPortableLocations(locations: readonly PortableLocation[]): PortableLocation[] {
  const locationsBySource = new Map<string, string>()
  for (const [machineText, portableText] of locations) {
    if (isUsableLocationSource(machineText)) locationsBySource.set(machineText, portableText)
  }
  return [...locationsBySource.entries()]
    .sort(([left], [right]) => right.length - left.length || left.localeCompare(right))
}

function replacePortableLocations(text: string, locations: readonly PortableLocation[]): string {
  const orderedLocations = orderedPortableLocations(locations)
  if (orderedLocations.length === 0) return text
  const replacements = new Map<string, string>(orderedLocations)
  const alternatives = orderedLocations.map(([machineText]) => escapeRegularExpression(machineText))
  const pattern = new RegExp(alternatives.join("|"), "g")
  return text.replace(pattern, (match: string) => replacements.get(match) ?? match)
}

const ansiSequencePattern = `(?:${String.fromCharCode(27)}\\[[0-9;]*m)*`
const viteTimestampPattern = new RegExp(
  `(^|\\n)(${ansiSequencePattern})\\d{1,2}[:.]\\d{1,2}[:.]\\d{1,2}` +
    `(?:[^\\S\\r\\n]*[A-Za-z.]{1,4}){0,2}` +
    `(?=${ansiSequencePattern}[^\\S\\r\\n]?${ansiSequencePattern}\\[vite\\])`,
  "g",
)
const viteBuildFailureDurationPattern =
  /(Build failed in )(?:[0-9]+(?:\.[0-9]+)?(?:ms|s)|[0-9]+m(?: [0-9]+s)?)/g
const viteTemporaryConfigPattern = /(vite\.config\.[cm]?[jt]s)\.timestamp-\d+-[0-9a-f]+(\.[cm]?[jt]s)/g

function normalizeVolatileViteText(text: string): string {
  return text
    .replace(viteBuildFailureDurationPattern, "$1<duration>")
    .replace(viteTemporaryConfigPattern, "$1.timestamp-<random>$2")
    .replace(viteTimestampPattern, "$1$2<time>")
}

export function makePortable(text: string, locations: readonly PortableLocation[]): string {
  return normalizeVolatileViteText(replacePortableLocations(text, locations))
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  return "The verification probe failed"
}

export function makePortableError(error: unknown, locations: readonly PortableLocation[]): Error {
  const message = errorText(error)
  return new Error(makePortable(message.length > 0 ? message : "The verification probe failed", locations))
}

function containsParentReferenceBeforeProbe(text: string): boolean {
  const marker = "<probe>"
  let markerIndex = text.indexOf(marker)
  while (markerIndex !== -1) {
    const token = text.slice(0, markerIndex).split(/[\s"'`(){}[\],:;]/).at(-1) ?? ""
    const segments = token.split(/[\\/]+/)
    if (segments.some((segment) => segment.endsWith(".."))) return true
    markerIndex = text.indexOf(marker, markerIndex + marker.length)
  }
  return false
}

export function containsMachinePath(text: string): boolean {
  const { workspace } = repositoryDirectories()
  const locations = [workspace, tmpdir()].flatMap(fileURLForms)
  return locations.some((location) => text.includes(location)) ||
    probeDirectoryPattern.test(text) ||
    containsParentReferenceBeforeProbe(text)
}

const decodeRuntimeResult = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  reactRuntime: Schema.String, bareRuntime: Schema.String, subpath: Schema.String, diagnostic: Schema.String,
})))

export function decodePortableRuntimeResult(contents: string, locations: readonly PortableLocation[]) {
  const result = decodeRuntimeResult(contents)
  return {
    reactRuntime: makePortable(result.reactRuntime, locations),
    bareRuntime: makePortable(result.bareRuntime, locations),
    subpath: makePortable(result.subpath, locations),
    diagnostic: makePortable(result.diagnostic, locations),
  }
}
