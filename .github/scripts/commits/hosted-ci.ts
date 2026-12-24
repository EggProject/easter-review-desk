import { basename } from "node:path"
import { controller, planner, positive } from "../config.ts"
import { ghJson, record, repository, type PullRequest } from "./local-ci-status.ts"

const runs = `repos/${repository}/actions/runs`

async function latestRun(pr: string, { branch, head }: PullRequest, signal: AbortSignal) {
  // Only the CI runs: every edit of the PR adds a title run for the same head and would fill the page.
  const endpoint = `repos/${repository}/actions/workflows/${basename(controller.workflow)}/runs?event=pull_request&head_sha=${head}&branch=${encodeURIComponent(branch)}`
  const response = await ghJson(["api", endpoint], process.env, signal)
  if (!record(response) || !Array.isArray(response.workflow_runs) || response.total_count !== response.workflow_runs.length) {
    throw new Error("Incomplete GitHub Actions run list")
  }
  let latest: { number: number; run: unknown } | undefined
  const candidates: unknown[] = response.workflow_runs
  for (const run of candidates) {
    if (!record(run) || typeof run.path !== "string") throw new Error("Invalid GitHub Actions run")
    if (run.path !== controller.workflow) continue
    if (!positive(run.run_number)) throw new Error("Invalid GitHub Actions run number")
    if (!latest || run.run_number > latest.number) latest = { number: run.run_number, run }
  }
  const run = latest?.run
  if (!record(run) || !positive(run.id) || !positive(run.run_attempt) ||
      run.head_sha !== head || run.head_branch !== branch || run.event !== "pull_request" ||
      !record(run.repository) || run.repository.full_name !== repository ||
      !record(run.head_repository) || run.head_repository.full_name !== repository ||
      !Array.isArray(run.pull_requests) || !run.pull_requests.some((item: unknown) =>
        record(item) && item.number === Number(pr) && record(item.head) && item.head.sha === head &&
        item.head.ref === branch && record(item.base) && item.base.ref === controller.branch)) {
    throw new Error(`No matching ${controller.workflow} run for PR #${pr} at ${head}`)
  }
  if (run.status !== "completed" || run.conclusion !== "success") {
    throw new Error(`Latest GitHub Actions run ${run.id} for PR #${pr} at ${head} did not succeed`)
  }
  return { id: run.id, attempt: run.run_attempt, url: `https://${controller.host}/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}` }
}

export async function verifyHostedCi(pr: string, request: PullRequest, signal: AbortSignal) {
  const run = await latestRun(pr, request, signal)
  const response = await ghJson(["api", `${runs}/${run.id}/jobs?filter=latest&per_page=100`], process.env, signal)
  if (!record(response) || !Array.isArray(response.jobs) || response.total_count !== response.jobs.length) {
    throw new Error("Incomplete GitHub Actions job list")
  }
  const jobs: unknown[] = response.jobs
  function successfulSteps(name: string, ...required: string[]) {
    const matches = jobs.filter(job => record(job) && job.name === name)
    const [job] = matches
    if (matches.length !== 1 || !record(job) || job.run_id !== run.id || job.head_sha !== request.head ||
        job.status !== "completed" || job.conclusion !== "success" || !Array.isArray(job.steps)) {
      throw new Error(`Expected one successful ${name} job in ${run.url}`)
    }
    const steps = job.steps.flatMap((step: unknown) =>
      record(step) && typeof step.name === "string" && step.status === "completed" && step.conclusion === "success" ? [step.name] : [])
    if (required.some(step => !steps.includes(step))) {
      throw new Error(`Expected one successful ${name} job with all required steps in ${run.url}`)
    }
    return steps
  }
  function verifyGroups(name: string, count: number, limit: number, ...steps: string[]) {
    const groups = jobs.filter(job => record(job) && typeof job.name === "string" &&
      job.name.startsWith(name + " ("))
    if (count > limit || groups.length !== limit) throw new Error(`Unexpected ${name} groups in ${run.url}`)
    for (let id = 1; id <= limit; id++) {
      const expected = `${name} (${id})`
      if (id <= count) {
        successfulSteps(expected, ...steps)
        continue
      }
      const skipped = groups.filter(job => record(job) && job.name === expected)
      const [job] = skipped
      if (skipped.length !== 1 || !record(job) || job.run_id !== run.id || job.head_sha !== request.head ||
          job.status !== "completed" || job.conclusion !== "skipped") {
        throw new Error(`Expected one skipped ${expected} job in ${run.url}`)
      }
    }
  }
  // A green workflow can contain skipped jobs. Require the exact work declared by gates.
  successfulSteps("plan", "Plan the affected work")
  const gates = successfulSteps("gates", "Check pull request commits")
  const markers = gates.filter(name => name.startsWith("Verified plan"))
  const plan = /^Verified plan \((true|false), (0|[1-9]\d*)\)$/u.exec(markers[0] ?? "")
  const count = Number(plan?.[2])
  const install = plan?.[1] === "true"
  if (markers.length !== 1 || !plan || count > planner.maxHostedBrowserGroups || (!install && count !== 0) ||
      install !== gates.includes("Execute the planned tasks and verify the reports")) {
    throw new Error(`Invalid or incomplete verified plan in ${run.url}`)
  }
  const verification = gates.filter(name => name.startsWith("Verification groups"))
  const checks = /^Verification groups \((0|[1-9]\d*)\)$/u.exec(verification[0] ?? "")
  if (install ? verification.length !== 1 || !checks : verification.length !== 0) {
    throw new Error(`Invalid verification group count in ${run.url}`)
  }
  verifyGroups("verify", Number(checks?.[1] ?? 0), planner.maxHostedVerificationGroups, "Verify selected tasks and files")
  verifyGroups("browser", count, planner.maxHostedBrowserGroups, "Run selected suites in pinned headed Chrome", "Verify the Playwright report against the selected suites")
  successfulSteps("CI complete", "Require every planned job")
  const current = await latestRun(pr, request, signal)
  if (current.id !== run.id || current.attempt !== run.attempt) throw new Error("GitHub Actions run changed during verification")
  return run
}
