import { spawnSync } from "node:child_process"

const fullSha = /^[0-9a-f]{40}$/u

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function gh(args: readonly string[], action: string): string {
  const result = spawnSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  if (result.status !== 0) {
    const detail = result.error?.message ?? (result.stderr.trim() || `exit ${result.status ?? result.signal}`)
    throw new Error(`${action}: ${detail}`)
  }
  return result.stdout
}

function ghJson(args: readonly string[], action: string): unknown {
  const output = gh(args, action)
  try {
    return JSON.parse(output)
  } catch {
    throw new Error(`${action}: gh returned invalid JSON`)
  }
}

function readMergeableHead(pr: string): string {
  const result = ghJson(["pr", "view", pr, "--json", "state,mergeable,headRefOid"], `could not inspect PR #${pr}`)
  if (!isObject(result) || typeof result.state !== "string" || typeof result.mergeable !== "string") {
    throw new Error(`PR #${pr} has no readable state or mergeability`)
  }
  if (result.state !== "OPEN") {
    throw new Error(`PR #${pr} is ${result.state}; expected OPEN`)
  }
  if (result.mergeable !== "MERGEABLE") {
    throw new Error(`PR #${pr} is ${result.mergeable}; expected MERGEABLE`)
  }
  if (typeof result.headRefOid !== "string" || !fullSha.test(result.headRefOid)) {
    throw new Error(`PR #${pr} has no valid headRefOid`)
  }
  return result.headRefOid
}

function requireGreenCi(head: string): number {
  const runs = ghJson(
    ["run", "list", "--workflow", "ci.yml", "--event", "pull_request", "--commit", head, "--limit", "1",
      "--json", "databaseId"],
    `could not list CI runs for head ${head}`,
  )
  if (Array.isArray(runs) && runs.length === 0) {
    throw new Error(`no pull request CI run for current head ${head}`)
  }
  const candidate: unknown = Array.isArray(runs) ? runs[0] : undefined
  if (!isObject(candidate) || typeof candidate.databaseId !== "number" ||
    !Number.isSafeInteger(candidate.databaseId) || candidate.databaseId < 1) {
    throw new Error(`could not identify the CI run for current head ${head}`)
  }

  const id = candidate.databaseId
  const run = ghJson(
    ["run", "view", String(id), "--json", "headSha,status,conclusion,jobs"],
    `could not inspect CI run ${id} for head ${head}`,
  )
  if (!isObject(run) || typeof run.headSha !== "string" || typeof run.status !== "string" ||
    typeof run.conclusion !== "string") {
    throw new Error(`CI run ${id} has no readable head SHA, status or conclusion`)
  }
  if (run.headSha !== head) {
    throw new Error(`CI run ${id} is for ${run.headSha}; current head is ${head}`)
  }
  if (run.status !== "completed") {
    throw new Error(`CI run ${id} for current head ${head} is ${run.status}; expected completed`)
  }
  if (run.conclusion !== "success") {
    throw new Error(`CI run ${id} for current head ${head} concluded ${run.conclusion}; expected success`)
  }
  // A skipped draft job can leave its workflow green without checking any commits.
  const checked = Array.isArray(run.jobs) && run.jobs.some((job: unknown) =>
    isObject(job) && job.name === "gates" && Array.isArray(job.steps) && job.steps.some((step: unknown) =>
      isObject(step) && step.name === "Check pull request commits" && step.conclusion === "success"))
  if (!checked) {
    throw new Error(`CI run ${id} for current head ${head} has no successful commit check`)
  }
  return id
}

function verifyMerge(pr: string): string {
  const merged = ghJson(["pr", "view", pr, "--json", "state,mergeCommit"], `could not verify merge of PR #${pr}`)
  if (!isObject(merged) || merged.state !== "MERGED" || !isObject(merged.mergeCommit) ||
    typeof merged.mergeCommit.oid !== "string" || !fullSha.test(merged.mergeCommit.oid)) {
    throw new Error(`PR #${pr} has no verified merge commit`)
  }
  const sha = merged.mergeCommit.oid
  const result = ghJson(["api", `repos/{owner}/{repo}/commits/${sha}`], `could not read merge commit ${sha}`)
  if (!isObject(result) || !isObject(result.commit) || typeof result.commit.message !== "string" ||
    result.commit.message.length === 0) {
    throw new Error(`merge commit ${sha} has no readable message`)
  }
  const body = result.commit.message.replace(/^[^\n]*(?:\n+|$)/u, "")
  if (body !== "") {
    throw new Error(`merge commit ${sha} of PR #${pr} has a nonempty body`)
  }
  return sha
}

function merge(args: readonly string[]): void {
  const [pr] = args
  if (args.length !== 1 || pr === undefined || !/^[1-9][0-9]*$/u.test(pr)) {
    throw new Error("usage: bun .github/scripts/commits/merge-pr.ts <pr-number>")
  }

  const head = readMergeableHead(pr)
  const ci = requireGreenCi(head)
  console.log(`PR #${pr} is MERGEABLE at ${head}; CI run ${ci} succeeded for that head`)
  gh(["pr", "merge", pr, "--merge", "--body", "", "--match-head-commit", head], `merge refused for PR #${pr} at ${head}`)
  const sha = verifyMerge(pr)
  console.log(`PR #${pr} merged as ${sha} with an empty body`)
}

try {
  merge(process.argv.slice(2))
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
