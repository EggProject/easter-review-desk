import manifest from "../../../package.json" with { type: "json" }
import { checks, ci, planner } from "../config.ts"

const { scripts, qualityDir, qualityFiles, ciDirs, warningPolicy, prototype, skillTests } = ci.root
export const qualityPath = `${scripts}/${qualityDir}`
export const skillTestPattern = `${skillTests.folder}/*/${skillTests.scripts}/${skillTests.pattern}`
export const rootCheckIds = Object.freeze([
  checks.typecheck, checks.lint, checks.quality, checks.affected, checks.prototype, checks.skillTests,
])

export type RootCheckId = (typeof rootCheckIds)[number]

export function isRootCheckId(value: string): value is RootCheckId {
  return rootCheckIds.includes(value)
}

// The Turbo task of a root check. Its key holds every tracked file.
export function rootTask(id: string) {
  return "//#check:" + id
}

function under(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`)
}

function isFile(path: string, files: readonly string[]): boolean {
  return files.includes(path)
}

function isSkillScript(path: string): boolean {
  return under(path, skillTests.folder) && path.slice(skillTests.folder.length + 1).split("/")[1] === skillTests.scripts
}

// A workspace change requires the boundary check. Only specific root inputs
// classify a changed path, independently of this general quality requirement.
export function rootChecks(changedFiles: readonly string[], workspaces: readonly string[] = manifest.workspaces): RootCheckId[] {
  const selected = new Set<RootCheckId>()

  for (const file of changedFiles) {
    if (under(file, ci.controller.scripts)) selected.add(checks.lint)
    if (under(file, scripts)) {
      selected.add(checks.typecheck)
      selected.add(checks.lint)
    }
    // The root manifest holds the entry points the quality probe exercises, and a
    // task input change of it selects no package task at all.
    if (under(file, qualityPath) || isFile(file, [planner.manifest, ...qualityFiles]) || workspaces.some(folder => under(file, folder))) {
      selected.add(checks.quality)
    }
    // The selection tests read the real task graph, so a graph change must rerun them.
    if (ciDirs.some((dir) => under(file, dir)) || isFile(file, [planner.graph, `${scripts}/${warningPolicy}`])) {
      selected.add(checks.affected)
    }
    if (under(file, prototype)) {
      selected.add(checks.prototype)
    }
    // Some skill tests also read documents and settings outside the scripts folders.
    if (isSkillScript(file) || skillTests.inputs.some((input) => under(file, input))) {
      selected.add(checks.skillTests)
    }
  }

  return rootCheckIds.filter((id) => selected.has(id))
}
