import { spawnSync } from "node:child_process"

export const repository = "EggProject/easter-review-desk-mcp"
const shaPattern = /^[0-9a-f]{40}$/u

export function sha(value: unknown, field: string): string {
  if (typeof value !== "string" || !shaPattern.test(value)) throw new Error(`invalid ${field} SHA`)
  return value
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function prNumber(args: readonly string[], entrypoint: string): string {
  const [pr] = args
  if (args.length !== 1 || pr === undefined || !/^[1-9][0-9]*$/u.test(pr) || !Number.isSafeInteger(Number(pr))) {
    throw new Error(`usage: bun .github/scripts/commits/${entrypoint}.ts <pr-number>`)
  }
  return pr
}

export function gh(args: readonly string[], env = process.env): string {
  const { REVIEW_DESK_CI_STATUS_TOKEN: _statusToken, ...childEnv } = env
  const result = spawnSync("gh", args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  if (result.status !== 0) {
    throw new Error(`GitHub CLI failed: ${result.error?.message ?? (result.stderr.trim() || result.signal || result.status)}`)
  }
  return result.stdout
}

export function ghJson(args: readonly string[], env = process.env): unknown {
  return JSON.parse(gh(args, env))
}

export interface PullRequest {
  readonly head: string
  readonly target: string
  readonly branch: string
}

export function readPullRequest(pr: string): PullRequest {
  const data = ghJson(["pr", "view", pr, "--repo", repository, "--json",
    "state,mergeable,isDraft,isCrossRepository,baseRefName,baseRefOid,headRefName,headRefOid"])
  if (!record(data) || data.state !== "OPEN" || data.mergeable !== "MERGEABLE" ||
      data.isDraft !== false || data.isCrossRepository !== false ||
      data.baseRefName !== "main" || typeof data.headRefName !== "string" || data.headRefName === "") {
    throw new Error(`PR #${pr} must be open, non-draft, mergeable and target main in the same repository`)
  }
  return { head: sha(data.headRefOid, "PR head"), target: sha(data.baseRefOid, "PR target"), branch: data.headRefName }
}

export type Status = "pending" | "success" | "failure" | "error"

export function publishStatus(head: string, runId: string, state: Status): void {
  const token = process.env.REVIEW_DESK_CI_STATUS_TOKEN
  if (!token) throw new Error("set REVIEW_DESK_CI_STATUS_TOKEN to the repository commit-status credential")
  const env = { ...process.env, GH_TOKEN: token, GH_HOST: "github.com" }
  const context = "local-ci"
  const description = `Local CI ${state} (${runId})`
  const endpoint = `repos/${repository}/statuses/${head}`
  const matches = (entry: unknown): boolean => record(entry) && entry.context === context &&
    entry.description === description && entry.state === state && typeof entry.id === "number"
  try {
    const status = ghJson(["api", "--method", "POST", endpoint, "-f", `state=${state}`,
      "-f", `context=${context}`, "-f", `description=${description}`], env)
    if (matches(status)) return
    throw new Error("unexpected status response")
  } catch (error) {
    const recent = ghJson(["api", `repos/${repository}/commits/${head}/statuses?per_page=100`], env)
    if (Array.isArray(recent) && matches(recent.find((entry: unknown) =>
      record(entry) && typeof entry.context === "string" && entry.context.toLowerCase() === context))) return
    throw new Error(`could not confirm ${state} status for run ${runId}`, { cause: error })
  }
}
