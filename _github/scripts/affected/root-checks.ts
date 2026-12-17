export const rootCheckIds = [
  "root-typecheck",
  "root-lint",
  "quality",
  "ci-affected",
  "prototype",
] as const

export type RootCheckId = (typeof rootCheckIds)[number]

const knownCheckIds: readonly string[] = rootCheckIds

export function isRootCheckId(value: string): value is RootCheckId {
  return knownCheckIds.includes(value)
}

function under(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`)
}

function isFile(path: string, files: readonly string[]): boolean {
  return files.includes(path)
}

export function rootChecks(changedFiles: readonly string[]): RootCheckId[] {
  const selected = new Set<RootCheckId>()

  for (const file of changedFiles) {
    if (under(file, "scripts")) {
      selected.add("root-typecheck")
      selected.add("root-lint")
    }
    // The root manifest holds the entry points the quality probe exercises, and a
    // task input change of it selects no package task at all.
    if (under(file, "scripts/quality") || isFile(file, ["package.json", "tsconfig.base.json", "eslint.config.mjs"])) {
      selected.add("quality")
    }
    // The selection tests read the real task graph, so a graph change must rerun them.
    if (under(file, "_github/workflows") || under(file, "_github/scripts") || isFile(file, ["turbo.json", "scripts/warnings/vite.mts"])) {
      selected.add("ci-affected")
    }
    if (under(file, "docs/prototype")) {
      selected.add("prototype")
    }
  }

  return rootCheckIds.filter((id) => selected.has(id))
}
