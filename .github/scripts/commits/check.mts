import { ci, controller as policy, planner } from "../config.ts"
import { homeFolder } from "../../../commitlint.config.mjs"
import { execFileSync, spawnSync } from "node:child_process"
import { delimiter, resolve } from "node:path"
import { validateRange } from "../affected/git-range.mts"

const workspace = resolve(import.meta.dirname, "../../..")
const tools = resolve(workspace, ci.root.testKit, "node_modules")
const fullSha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u

// Reads every commit and not the final tree, because a path that a later commit deletes stays in the history.
function homeFolderFindings(range: string): string[] {
  const git = (args: readonly string[]) => execFileSync("git", args, { encoding: "utf8", input: "", maxBuffer: planner.maxBufferBytes })
  // The .gitattributes of the pull request could call a text file binary, so Git reads the attributes of an empty tree.
  const noAttributes = `--attr-source=${git(["hash-object", "-t", "tree", "--stdin"]).trim()}`
  return git(["rev-list", "--reverse", range]).split("\n").filter((sha) => sha !== "").flatMap((sha) => {
    const findings = homeFolder.test(git(["show", "-s", "--no-show-signature", "--no-notes", "--format=%B", sha]))
      ? [`${sha}: the commit message`] : []
    const show = (...options: readonly string[]) => git([noAttributes, "-c", "core.quotePath=false", "show", "--cc", "--root", "--format=",
      "--no-renames", "--diff-filter=d", "--no-show-signature", ...options, sha])
    if (show("--name-only", "-z").split("\0").some((name) => homeFolder.test(`/${name}`))) findings.push(`${sha}: a file name`)
    // In the --cc patch of a merge, a line that no parent has is marked once for every parent.
    const patch = show("--unified=0", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=/", "--dst-prefix=/")
    let file = ""
    let columns = 0
    for (const line of patch.split("\n")) {
      const hunk = /^(@{2,}) /u.exec(line)
      if (line.startsWith("diff --")) columns = 0
      else if (columns === 0 && line.startsWith("+++ ")) file = line.slice(4)
      else if (hunk?.[1] !== undefined) columns = hunk[1].length - 1
      else if (columns > 0 && line.startsWith("+".repeat(columns)) && homeFolder.test(line.slice(columns))) {
        findings.push(`${sha}: ${homeFolder.test(file) ? "a file name" : file.replace(/^("?)\//u, "$1")}`)
      }
    }
    return findings
  })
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
  const findings = [...new Set(homeFolderFindings(`${base}..${head}`))]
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
