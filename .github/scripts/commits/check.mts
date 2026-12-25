import { ci, controller as policy } from "../config.ts"
import { commitPlaces } from "./home-folder.mts"
import { execFileSync, spawnSync } from "node:child_process"
import { delimiter, resolve } from "node:path"
import { validateRange } from "../affected/git-range.mts"

const workspace = resolve(import.meta.dirname, "../../..")
const tools = resolve(workspace, ci.root.testKit, "node_modules")
const fullSha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u

// Reads every commit and not the final tree, because a path that a later commit deletes stays in the history.
function homeFolderFindings(range: string): string[] {
  return execFileSync("git", ["rev-list", "--reverse", range], { encoding: "utf8" }).split("\n").filter((sha) => sha !== "")
    .flatMap((sha) => commitPlaces(sha).map((place) => `${sha}: ${place}`))
}

function checkCommits(args: readonly string[]): number {
  const [base, head] = args
  if (args.length !== 2 || base === undefined || head === undefined || !fullSha.test(base) || !fullSha.test(head)) {
    throw new Error("usage: node .github/scripts/commits/check.mts <base-sha> <head-sha>")
  }

  validateRange(process.cwd(), { base, head })
  const revisions = execFileSync("git", ["rev-list", ...policy.selection, `${base}..${head}`], {
    encoding: "utf8",
  }).split("\n").filter((sha) => sha !== "")
  const findings = homeFolderFindings(`${base}..${head}`)
  if (findings.length > 0) {
    // The log is public, so it names the place and never the path.
    console.error(`The path of a home folder on somebody's computer is in the history of this pull request:\n${findings.join("\n")}`)
    console.error("Rewrite the history of the branch and force-push it. A new commit that deletes the path is not enough.")
    return 1
  }
  const commitlint = process.env.COMMITLINT_BIN ?? resolve(tools, ".bin/commitlint")
  const env = {
    ...process.env,
    NODE_PATH: [tools, process.env.NODE_PATH].filter(Boolean).join(delimiter),
  }

  for (const sha of revisions) {
    const message = execFileSync("git", ["show", ...policy.inspection, sha], {
      encoding: "utf8",
    })
    const result = spawnSync(commitlint, ["--config", resolve(workspace, policy.commitlint), "--no-color", "--strict"], {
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
