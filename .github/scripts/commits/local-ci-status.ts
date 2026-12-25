import { controller as policy } from "../config.ts"
import { isObject as record } from "effect/Predicate"
import { spawnSync } from "node:child_process"
import { setTimeout } from "node:timers/promises"

export const repository = policy.repository
const shaPattern = /^[0-9a-f]{40}$/u

export function sha(value: unknown, field: string): string {
  if (typeof value !== "string" || !shaPattern.test(value)) throw new Error(`invalid ${field} SHA`)
  return value
}

export { record }

const statusRecipe = 'REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)"'

export function prNumber(args: readonly string[], entrypoint: string): string {
  const [pr] = args
  if (args.length !== 1 || pr === undefined || !/^[1-9][0-9]*$/u.test(pr) || !Number.isSafeInteger(Number(pr))) {
    const command = `bun ${policy.scripts}/commits/${entrypoint}.ts <pr-number>`
    throw new Error(`usage: ${command}` + (entrypoint === "local-ci" ? `\n${statusRecipe} ${command}` : ""))
  }
  return pr
}

function readOnly([command, action, ...args]: readonly string[]): boolean {
  if (command === "pr") return action === "view" || action === "list"
  if (command === "release") return action === "view"
  if (command !== "api" || !action) return false
  const options = [action, ...args]
  let get = false
  let fields = false
  for (let index = 0; index < options.length; index++) {
    const arg = options[index]
    if (!arg?.startsWith("-")) continue
    if (arg === "-XGET" || arg === "--method=GET") get = true
    else if (arg === "--method" || arg === "-X") {
      if (options[++index] !== "GET") return false
      get = true
    } else if (arg === "-f" || arg === "-F" || arg === "--field" || arg === "--raw-field") {
      fields = true
      if (!options[++index] || options[index]?.startsWith("-")) return false
    } else return false
  }
  return get || !fields
}

const transport = [
  /\b(?:connection (?:reset|refused|timed out|closed|aborted)|could not (?:resolve host|connect to)|failed to connect|error connecting to)\b/iu,
  /\b(?:i\/o timeout|TLS handshake timeout|unexpected EOF|network is unreachable|no such host|ECONNRESET|ECONNREFUSED|ETIMEDOUT|context deadline exceeded)\b/iu,
]

function transient(message: string): boolean {
  const status = /\b(?:HTTP(?:\/\d(?:\.\d)?)?|The requested URL returned error:)\s+(\d{3})\b/iu.exec(message)
  if (status) return status[1]?.startsWith("5") === true
  if (message.includes("GraphQL:") || message.includes("Something went wrong while executing your query")) {
    return /^GitHub CLI failed: (?:GraphQL|gh): Something went wrong while executing your query(?:\. Please include `[A-F0-9:]+` when reporting this issue\.|\.)?$/u.test(message)
  }
  return transport.some(pattern => pattern.test(message))
}

export async function retryRead<T>(read: (attempt: number) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const delays = policy.readDelaysMs
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    try {
      return await read(attempt)
    } catch (error) {
      const delay = delays[attempt]
      if (delay === undefined || !(error instanceof Error) || !transient(error.message)) throw error
      await setTimeout(delay, undefined, { signal })
    }
  }
}

export async function gh(args: readonly string[], env = process.env, signal?: AbortSignal): Promise<string> {
  const { REVIEW_DESK_CI_STATUS_TOKEN: statusToken, ...childEnv } = env
  const run = async () => {
    const result = spawnSync("gh", args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    if (result.status === 0) return result.stdout
    let detail = result.error?.message ?? (result.stderr.trim() || result.signal || String(result.status))
    for (const token of [env.GH_TOKEN, env.GITHUB_TOKEN, env.GH_ENTERPRISE_TOKEN, env.GITHUB_ENTERPRISE_TOKEN, statusToken]) {
      if (token) detail = detail.replaceAll(token, "[redacted]")
    }
    detail = detail.replace(/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]+/gu, "[redacted]")
    throw new Error(`GitHub CLI failed: ${detail}`)
  }
  return readOnly(args) ? retryRead(run, signal) : run()
}

export async function ghJson(args: readonly string[], env = process.env, signal?: AbortSignal): Promise<unknown> {
  const response = await gh(args, env, signal)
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

// The workflows that look for the path of a home folder in texts set this label.
const pathLeakLabel = "path-leak"

export function isLabels(value: unknown): value is readonly { readonly name: string }[] {
  return Array.isArray(value) && value.every((label) => record(label) && "name" in label && typeof label.name === "string")
}

function validatePullRequest(pr: string, data: unknown) {
  if (!record(data) || data.state !== "OPEN" ||
      data.isDraft !== false || data.isCrossRepository !== false ||
      data.baseRefName !== policy.branch || typeof data.headRefName !== "string" || data.headRefName === "") {
    throw new Error(`PR #${pr} must be open, non-draft, mergeable and target main in the same repository`)
  }
  if (!isLabels(data.labels)) throw new Error(`PR #${pr} has no readable list of labels`)
  if (data.labels.some((label) => label.name === pathLeakLabel)) {
    throw new Error(`PR #${pr} has the label ${pathLeakLabel}: remove the path of a home folder and the earlier versions of the text ` +
      "that contain it, then a member of the organization removes the label")
  }
  const request: PullRequest = {
    head: sha(data.headRefOid, "PR head"), target: sha(data.baseRefOid, "PR target"), branch: data.headRefName,
  }
  return { request, mergeable: data.mergeable }
}

export async function readPullRequest(pr: string, {
  read = () => ghJson(["pr", "view", pr, "--repo", repository, "--json",
    "state,mergeable,isDraft,isCrossRepository,baseRefName,baseRefOid,headRefName,headRefOid,labels"], process.env, signal),
  sleep = (milliseconds, signal) => setTimeout(milliseconds, undefined, { signal }),
  expected, signal,
}: ReadOptions = {}): Promise<PullRequest & { readonly initialTarget: string }> {
  let pinned = expected
  for (let retries = 0; ; retries++) {
    signal?.throwIfAborted()
    const { request, mergeable } = validatePullRequest(pr, await read())
    pinned ??= request
    if (request.head !== pinned.head || request.branch !== pinned.branch) {
      throw new Error("PR head or source branch changed; rerun the check")
    }
    if (mergeable === "MERGEABLE") return { ...request, initialTarget: pinned.target }
    if (mergeable !== "UNKNOWN") {
      throw new Error(`PR #${pr} must be open, non-draft, mergeable and target main in the same repository`)
    }
    if (retries === policy.mergeRetries) throw new Error(`PR #${pr} mergeable UNKNOWN timed out after ${policy.mergeRetries} retries at ${policy.mergeDelayMs / 1000}-second intervals`)
    await sleep(policy.mergeDelayMs, signal)
  }
}

export type Status = "pending" | "success" | "failure" | "error"

export async function publishStatus(head: string, runId: string, state: Status): Promise<void> {
  const token = process.env.REVIEW_DESK_CI_STATUS_TOKEN
  if (!token) throw new Error(`Set the repository commit-status credential with ${statusRecipe}`)
  const env = { ...process.env, GH_TOKEN: token, GH_HOST: policy.host }
  const context = "local-ci"
  const description = `Local CI ${state} (${runId})`
  const endpoint = `repos/${repository}/statuses/${head}`
  const matches = (entry: unknown): boolean => record(entry) && entry.context === context &&
    entry.description === description && entry.state === state && typeof entry.id === "number"
  try {
    const status = await ghJson(["api", "--method", "POST", endpoint, "-f", `state=${state}`,
      "-f", `context=${context}`, "-f", `description=${description}`], env)
    if (matches(status)) return
    throw new Error("unexpected status response")
  } catch (error) {
    throw new Error(`could not confirm ${state} status for run ${runId}`, { cause: error })
  }
}
