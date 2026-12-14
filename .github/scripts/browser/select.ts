import { execFileSync } from "node:child_process"
import { validateRange } from "../affected/git-range.ts"
import { browserInputs, browserTasks } from "./tasks.ts"

const commitSha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

function main([base, head, ...extra]: readonly string[]): void {
  if (base === undefined || head === undefined || extra.length > 0 || !commitSha.test(base) || !commitSha.test(head)) {
    throw new Error("usage: select.ts <base commit SHA> <head commit SHA>")
  }

  validateRange(process.cwd(), { base, head })
  const changed = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", `${base}...${head}`], {
    encoding: "utf8",
  }).split("\0").filter((path) => path !== "")

  console.log(`changed paths ${JSON.stringify(changed)}`)
  for (const [task, inputs] of Object.entries(browserTasks)) {
    const reasons = browserInputs(task, inputs, changed)
    if (reasons.length === 0) {
      console.log(`skip ${task} (no changed inputs)`)
    } else {
      console.log(`select ${task} for ${JSON.stringify(reasons)}`)
      console.log(`task ${task}`)
    }
  }
  const verify = changed.some((path) =>
    path === ".github/workflows/ci.yml" ||
    path.startsWith(".github/scripts/browser/") ||
    path.startsWith("packages/test-kit/ci/browser/"),
  )
  console.log(`verify ${String(verify)}`)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  if (!(error instanceof Error)) throw error
  console.error(`browser selection: ${error.message}`)
  process.exitCode = 2
}
