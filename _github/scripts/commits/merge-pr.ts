import { spawnSync } from "node:child_process"
import { resolve } from "node:path"
import { reportRelease, runRelease } from "./local-ci-release.ts"
import { localCi } from "./local-ci.ts"
import { gh, ghJson, prNumber, record, repository, sha } from "./local-ci-status.ts"

let confirmed = false
try {
  const pr = prNumber(process.argv.slice(2), "merge-pr")
  process.exitCode = await localCi(pr, async ({ head, target, runId, evidence, origin, workflowRoot }, signal) => {
    console.log(`PR #${pr} is MERGEABLE at ${head}; local CI ${runId} passed. Evidence: ${evidence}`)
    const request = ghJson(["pr", "view", pr, "--repo", repository, "--json", "title,body,headRefOid,baseRefName,baseRefOid"])
    if (!record(request) || request.baseRefName !== "main" || request.headRefOid !== head || request.baseRefOid !== target) {
      throw new Error("PR head or target changed while reading the title; rerun local CI")
    }
    const { title } = request
    if (typeof title !== "string" || !title.trim() || /[\r\n]/u.test(title)) throw new Error("invalid PR title")
    if (typeof request.body !== "string" || request.body.includes("BEGIN_COMMIT_OVERRIDE")) {
      throw new Error("expected a PR description without a release-please commit override")
    }
    const body = `Pull request #${pr}`
    const root = resolve(import.meta.dirname, "../../..")
    const tools = resolve(root, "packages/test-kit/node_modules")
    const lint = spawnSync(process.execPath, [resolve(tools, "@commitlint/cli/cli.js"),
      "--config", resolve(root, "commitlint.config.mjs"), "--no-color", "--strict"], {
      cwd: root, env: { NODE_PATH: tools }, input: `${title}\n\n${body}\n`, stdio: ["pipe", "inherit", "inherit"],
    })
    if (lint.status !== 0) throw new Error(`commitlint failed for PR #${pr} squash message`, { cause: lint.error })
    signal.throwIfAborted()
    gh(["pr", "merge", pr, "--squash", "--match-head-commit", head, "--repo", repository,
      "--subject", title, "--body", body])
    const merged = ghJson(["pr", "view", pr, "--repo", repository, "--json", "state,mergeCommit"])
    if (!record(merged) || merged.state !== "MERGED" || !record(merged.mergeCommit)) {
      throw new Error(`could not confirm PR #${pr} is MERGED with a resulting commit`)
    }
    const landed = sha(merged.mergeCommit.oid, "resulting commit")
    confirmed = true
    console.log(`PR #${pr} merged as ${landed}`)
    return reportRelease(await runRelease(evidence, signal, { landed, head, origin }), { landed, workflowRoot })
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = confirmed ? 2 : 1
}
