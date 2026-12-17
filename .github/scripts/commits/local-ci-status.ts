import { isObject as record } from "effect/Predicate"
import { spawnSync } from "node:child_process"
import { setTimeout } from "node:timers/promises"

export const repository = "EggProject/easter-review-desk-mcp"
const shaPattern = /^[0-9a-f]{40}$/u

export function sha(value: unknown, field: string): string {
  if (typeof value !== "string" || !shaPattern.test(value)) throw new Error(`invalid ${field} SHA`)
  return value
}

export { record }

export function prNumber(args: readonly string[], entrypoint: string): string {
  const [pr] = args
  if (args.length !== 1 || pr === undefined || !/^[1-9][0-9]*$/u.test(pr) || !Number.isSafeInteger(Number(pr))) {
    throw new Error(`usage: bun .github/scripts/commits/${entrypoint}.ts <pr-number>`)
  }
  return pr
}

export function gh(args: readonly string[], env = process.env): string {
  const { REVIEW_DESK_CI_STATUS_TOKEN: statusToken, ...childEnv } = env
  const result = spawnSync("gh", args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  if (result.status !== 0) {
    let detail = result.error?.message ?? (result.stderr.trim() || result.signal || String(result.status))
    for (const token of [env.GH_TOKEN, env.GITHUB_TOKEN, env.GH_ENTERPRISE_TOKEN, env.GITHUB_ENTERPRISE_TOKEN, statusToken]) {
      if (token) detail = detail.replaceAll(token, "[redacted]")
    }
    detail = detail.replace(/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]+/gu, "[redacted]")
    throw new Error(`GitHub CLI failed: ${detail}`)
  }
  return result.stdout
}

export function ghJson(args: readonly string[], env = process.env): unknown {
  const response = gh(args, env)
  try {
    return JSON.parse(response)
  } catch {
    throw new Error("GitHub CLI returned invalid JSON")
  }
}

export interface PullRequest {
  readonly head: string
  readonly target: string
  readonly branch: string
}

interface ReadOptions {
  readonly read?: () => unknown
  readonly sleep?: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  readonly expected?: PullRequest
  readonly signal?: AbortSignal
}

function validatePullRequest(pr: string, data: unknown) {
  if (!record(data) || data.state !== "OPEN" ||
      data.isDraft !== false || data.isCrossRepository !== false ||
      data.baseRefName !== "main" || typeof data.headRefName !== "string" || data.headRefName === "") {
    throw new Error(`PR #${pr} must be open, non-draft, mergeable and target main in the same repository`)
  }
  const request: PullRequest = {
    head: sha(data.headRefOid, "PR head"), target: sha(data.baseRefOid, "PR target"), branch: data.headRefName,
  }
  return { request, mergeable: data.mergeable }
}

export async function readPullRequest(pr: string, {
  read = () => ghJson(["pr", "view", pr, "--repo", repository, "--json",
    "state,mergeable,isDraft,isCrossRepository,baseRefName,baseRefOid,headRefName,headRefOid"]),
  sleep = (milliseconds, signal) => setTimeout(milliseconds, undefined, { signal }),
  expected, signal,
}: ReadOptions = {}): Promise<PullRequest> {
  let pinned = expected
  for (let retries = 0; ; retries++) {
    signal?.throwIfAborted()
    const { request, mergeable } = validatePullRequest(pr, read())
    pinned ??= request
    if (request.head !== pinned.head || request.target !== pinned.target || request.branch !== pinned.branch) {
      throw new Error("PR head, target or origin/main changed; rerun local CI")
    }
    if (mergeable === "MERGEABLE") return request
    if (mergeable !== "UNKNOWN") {
      throw new Error(`PR #${pr} must be open, non-draft, mergeable and target main in the same repository`)
    }
    if (retries === 12) throw new Error(`PR #${pr} mergeable UNKNOWN timed out after 12 retries at 5-second intervals`)
    await sleep(5000, signal)
  }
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
    throw new Error(`could not confirm ${state} status for run ${runId}`, { cause: error })
  }
}
