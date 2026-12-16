import { isRootCheckId, type RootCheckId } from "../affected/root-checks.ts"

const taskId = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+#[a-zA-Z0-9_][a-zA-Z0-9_:-]*$/u
const suiteName = /^[a-z0-9][a-z0-9-]*$/u

export interface Plan {
  readonly install: boolean
  readonly checks: readonly RootCheckId[]
}

export interface BrowserGroup {
  readonly id: number
  readonly suites: readonly string[]
  readonly prerequisites: readonly string[]
}

function unique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length
}

function lines(output: string): string[] {
  return output.trimEnd() === "" ? [] : output.trimEnd().split("\n")
}

export function readPlan(output: string): Plan {
  const [install, ...rest] = lines(output)
  const checks = rest.map((line) => line.startsWith("check ") ? line.slice(6) : "")
  if ((install !== "install true" && install !== "install false") || !checks.every(isRootCheckId) ||
      !unique(checks) || (install === "install false" && checks.length !== 0)) {
    throw new Error("invalid affected install or root-check plan")
  }
  return { install: install === "install true", checks }
}

export function readTasks(output: string, checks: readonly RootCheckId[]): readonly string[] {
  const entries = lines(output)
  const tasks = entries.filter((entry) => entry.startsWith("task ")).map((entry) => entry.slice(5))
  if (!unique(tasks) || !tasks.every((id) => taskId.test(id)) ||
      JSON.stringify(entries) !== JSON.stringify([
        ...tasks.map((id) => `task ${id}`), ...checks.map((id) => `check ${id}`),
      ])) {
    throw new Error("invalid affected task plan or inconsistent root checks")
  }
  return tasks
}

export function readBrowserMatrix(output: string): readonly BrowserGroup[] {
  const matrix: unknown = JSON.parse(output)
  if (typeof matrix !== "object" || matrix === null || !("include" in matrix) ||
      Object.keys(matrix).length !== 1 || !Array.isArray(matrix.include) || matrix.include.length > 16) {
    throw new Error("invalid browser matrix")
  }
  const groups = matrix.include.map((entry: unknown, index: number): BrowserGroup => {
    if (typeof entry !== "object" || entry === null || Object.keys(entry).length !== 3 ||
        !("id" in entry) || entry.id !== index + 1 ||
        !("suites" in entry) || typeof entry.suites !== "string" ||
        !("prerequisites" in entry) || typeof entry.prerequisites !== "string") {
      throw new Error("invalid browser group")
    }
    const suites = entry.suites.split(" ")
    const prerequisites = entry.prerequisites === "" ? [] : entry.prerequisites.split(" ")
    if (!suites.every((suite) => suiteName.test(suite)) ||
        !prerequisites.every((task) => taskId.test(task)) || !unique(prerequisites)) {
      throw new Error("invalid browser suite or prerequisite")
    }
    return { id: index + 1, suites, prerequisites }
  })
  if (!unique(groups.flatMap(({ suites }) => suites))) throw new Error("duplicate browser suite")
  return groups
}
