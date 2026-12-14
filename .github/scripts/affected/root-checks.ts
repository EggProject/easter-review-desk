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
    if (under(file, "scripts/quality") || isFile(file, ["tsconfig.base.json", "eslint.config.mjs"])) {
      selected.add("quality")
    }
    if (under(file, ".github/workflows") || under(file, ".github/scripts")) {
      selected.add("ci-affected")
    }
    if (under(file, "docs/prototype")) {
      selected.add("prototype")
    }
  }

  return rootCheckIds.filter((id) => selected.has(id))
}
