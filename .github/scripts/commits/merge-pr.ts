import { ci, controller as policy } from "../config.ts"
import { spawnSync } from "node:child_process"
import { appendFileSync } from "node:fs"
import { resolve } from "node:path"
import { reportRelease, runRelease } from "./local-ci-release.ts"
import { checkPullRequest, type Followup } from "./local-ci.ts"
import { checkVersion, releaseVersion, versionPrefix } from "./version-pr.ts"
import { gh, ghJson, prNumber, record, repository, sha } from "./local-ci-status.ts"

let confirmed = false
export async function mergePr(pr: string, followup?: Followup): Promise<number> {
  return checkPullRequest(pr, "merge", async ({ bootstrap, controller, version, recheck, head, branch, target, runId, evidence, origin, workflowRoot }, signal) => {
    const check = version ? "version inspection" : "GitHub Actions verification"
    console.log(`PR #${pr} is MERGEABLE at ${head}; ${check} ${runId} passed. Evidence: ${evidence}`)
    const request = await ghJson(["pr", "view", pr, "--repo", repository, "--json", "title,body,headRefOid,headRefName,baseRefName,baseRefOid,mergeable"], process.env, signal)
    if (!record(request) || request.baseRefName !== policy.branch || request.headRefOid !== head || request.headRefName !== branch ||
        ((version || bootstrap) && request.baseRefOid !== target)) {
      throw new Error("PR head or target changed while reading the title; rerun the check")
    }
    sha(request.baseRefOid, "PR target")
    if (request.mergeable === "UNKNOWN") await recheck("verify mergeability after title read")
    else if (request.mergeable !== "MERGEABLE") throw new Error(`PR #${pr} is not mergeable`)
    const { title } = request
    if (typeof title !== "string" || !title.trim() || /[\r\n]/u.test(title)) throw new Error("invalid PR title")
    if (typeof request.body !== "string" || request.body.includes("BEGIN_COMMIT_OVERRIDE")) {
      throw new Error("expected a PR description without a release-please commit override")
    }
    const body = `Pull request #${pr}`
    const root = resolve(import.meta.dirname, "../../..")
    const tools = resolve(root, ci.root.testKit, "node_modules")
    const lint = spawnSync(process.execPath, [resolve(tools, "@commitlint/cli/cli.js"),
      "--config", resolve(root, policy.commitlint), "--no-color", "--strict"], {
      cwd: root, env: { NODE_PATH: tools }, input: `${title}\n\n${body}\n`, stdio: ["pipe", "inherit", "inherit"],
    })
    if (lint.status !== 0) throw new Error(`commitlint failed for PR #${pr} squash message`, { cause: lint.error })
    if (version) {
      if (releaseVersion(title) !== version.version) throw new Error("version title changed")
      await recheck("verify version before squash")
      await checkVersion(pr, head, target, version.version, signal, followup ? "local" : "hosted")
    } else if (title.startsWith(versionPrefix)) {
      throw new Error("release title requires the version branch")
    }
    if (bootstrap) await recheck("verify bootstrap before squash")
    signal.throwIfAborted()
    await gh(["pr", "merge", pr, ...policy.squash, head, "--repo", repository,
      "--subject", title, "--body", body])
    const merged = await ghJson(["pr", "view", pr, "--repo", repository, "--json", "state,mergeCommit"], process.env, signal)
    if (!record(merged) || merged.state !== "MERGED" || !record(merged.mergeCommit)) {
      throw new Error(`could not confirm PR #${pr} is MERGED with a resulting commit`)
    }
    const landed = sha(merged.mergeCommit.oid, "resulting commit")
    confirmed = true
    console.log(`PR #${pr} merged as ${landed}`)
    appendFileSync(resolve(evidence, "run.log"), `PR #${pr} merged as ${landed}\n`)
    return reportRelease(await runRelease(evidence, signal, { controller, landed, head, origin, version: version?.version }), { landed, workflowRoot })
  }, followup)
}

if (import.meta.main) try {
  process.exitCode = await mergePr(prNumber(process.argv.slice(2), "merge-pr"))
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = confirmed ? 2 : 1
}
