import { spawnSync } from "node:child_process"

export interface CommitRange {
  readonly base: string
  readonly head: string
}

class AffectedRangeError extends Error {}

interface GitResult {
  readonly status: number
  readonly stdout: string
  readonly stderr: string
}

function git(root: string, args: readonly string[]): GitResult {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" })
  if (result.error !== undefined) {
    throw new Error(`could not run git ${args.join(" ")}`, { cause: result.error })
  }
  return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr }
}

export function validateRange(root: string, range: CommitRange): void {
  if (range.base === "") {
    throw new AffectedRangeError("the base commit is missing")
  }
  if (range.head === "") {
    throw new AffectedRangeError("the head commit is missing")
  }

  const shallow = git(root, ["rev-parse", "--is-shallow-repository"])
  if (shallow.status !== 0) {
    throw new AffectedRangeError(`could not read the repository history: ${shallow.stderr.trim()}`)
  }
  if (shallow.stdout.trim() === "true") {
    throw new AffectedRangeError(
      "the checkout has a shallow history, so the selection cannot be trusted; fetch the full history",
    )
  }

  const commits = [
    { label: "base", sha: range.base },
    { label: "head", sha: range.head },
  ] as const
  for (const commit of commits) {
    const resolved = git(root, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${commit.sha}^{commit}`])
    if (resolved.status !== 0 || resolved.stdout.trim() === "") {
      throw new AffectedRangeError(`the ${commit.label} commit ${commit.sha} is not present in the checkout`)
    }
  }
}

export function changedFiles(root: string, range: CommitRange): string[] {
  const diff = git(root, ["diff", "--name-only", "--no-renames", "-z", `${range.base}...${range.head}`, "--"])
  if (diff.status !== 0) {
    throw new AffectedRangeError(`could not compare the commits: ${diff.stderr.trim()}`)
  }
  return diff.stdout.split("\0").filter((line) => line !== "")
}
