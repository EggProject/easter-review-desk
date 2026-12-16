import { execFileSync, spawnSync } from "node:child_process"
import { delimiter, resolve } from "node:path"
import { validateRange } from "../affected/git-range.mts"

const workspace = resolve(import.meta.dirname, "../../..")
const tools = resolve(workspace, "packages/test-kit/node_modules")
const fullSha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u

function checkCommits(args: readonly string[]): number {
  const [base, head] = args
  if (args.length !== 2 || base === undefined || head === undefined || !fullSha.test(base) || !fullSha.test(head)) {
    throw new Error("usage: node .github/scripts/commits/check.mts <base-sha> <head-sha>")
  }

  validateRange(process.cwd(), { base, head })
  const revisions = execFileSync("git", ["rev-list", "--reverse", "--no-merges", `${base}..${head}`], {
    encoding: "utf8",
  }).split("\n").filter((sha) => sha !== "")
  const commitlint = process.env.COMMITLINT_BIN ?? resolve(tools, ".bin/commitlint")
  const env = {
    ...process.env,
    NODE_PATH: [tools, process.env.NODE_PATH].filter(Boolean).join(delimiter),
  }

  for (const sha of revisions) {
    const message = execFileSync("git", ["show", "--no-renames", "--no-show-signature", "--no-notes", "-s", "--format=%B", sha], {
      encoding: "utf8",
    })
    const result = spawnSync(commitlint, ["--config", resolve(workspace, "commitlint.config.mjs"), "--no-color", "--strict"], {
      env,
      input: message,
      stdio: ["pipe", "inherit", "inherit"],
    })
    if (result.status !== 0) {
      const detail = result.error?.message ?? (result.signal === null ? "" : `terminated by ${result.signal}`)
      console.error(`commitlint failed for commit ${sha}${detail === "" ? "" : `: ${detail}`}`)
      return result.status ?? 1
    }
  }

  console.log(`commitlint checked ${revisions.length} commits in ${base}..${head}`)
  return 0
}

try {
  process.exitCode = checkCommits(process.argv.slice(2))
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
