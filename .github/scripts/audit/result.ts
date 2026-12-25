// Node.js itself ends with 1 when it cannot run a script, so a finding has a status of its own.
export const PASSED = 0
export const NOT_CHECKED = 1
export const FOUND = 3

export interface Result {
  readonly lines: readonly string[]
  readonly status: number
}

const REPAIR = "What to do stands in .agents/skills/pull-requests/SKILL.md."

// A lockfile that could not be checked decides the status, because it may hide a finding.
export function conclude(statuses: readonly number[]): Result {
  if (statuses.includes(NOT_CHECKED)) {
    return { lines: ["FAILED: a lockfile could not be checked. The reason stands above.", REPAIR], status: NOT_CHECKED }
  }
  if (statuses.includes(FOUND)) {
    return { lines: ["FAILED: a package has a known vulnerability of the severity high or critical.", REPAIR], status: FOUND }
  }
  return { lines: [], status: PASSED }
}
