import { readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { Schema } from "effect"
import { workspaceRoot } from "./browser-inputs.ts"

const config = Schema.Struct({
  tasks: Schema.Record(Schema.String, Schema.Struct({
    inputs: Schema.optional(Schema.Array(Schema.String)),
    dependsOn: Schema.optional(Schema.Array(Schema.String)),
  })),
})
const { tasks } = Schema.decodeUnknownSync(Schema.fromJsonString(config))(
  readFileSync(join(workspaceRoot, "turbo.json"), "utf8"),
)

export function graph(names: readonly string[]) {
  const reachable = new Set(names)
  for (const name of reachable) {
    for (const dependency of tasks[name]?.dependsOn ?? []) {
      if (dependency !== "^build") reachable.add(dependency)
    }
  }
  return [...reachable].map((taskId) => ({
    taskId, dependencies: tasks[taskId]?.dependsOn ?? [],
  }))
}

export function affected(names: readonly string[], paths: readonly string[], only = false) {
  const selected = names.filter((name) => tasks[name]?.inputs?.some((input) => {
    const pattern = input.startsWith("$TURBO_ROOT$/")
      ? input.slice("$TURBO_ROOT$/".length)
      : `packages/test-kit/${input}`
    const prefix = pattern.split(/[*?\[{]/, 1)[0] ?? ""
    return paths.some((path) => path.startsWith(prefix) && matchesGlob(path, pattern))
  }))
  return only ? selected.map((taskId) => ({ taskId, dependencies: [] })) : graph(selected)
}
