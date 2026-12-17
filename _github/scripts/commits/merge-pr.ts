import { reportRelease, runRelease } from "./local-ci-release.ts"
import { localCi } from "./local-ci.ts"
import { gh, ghJson, prNumber, record, repository, sha } from "./local-ci-status.ts"

let confirmed = false
try {
  const pr = prNumber(process.argv.slice(2), "merge-pr")
  process.exitCode = await localCi(pr, async ({ head, runId, evidence, origin, workflowRoot }, signal) => {
    console.log(`PR #${pr} is MERGEABLE at ${head}; local CI ${runId} passed. Evidence: ${evidence}`)
    gh(["pr", "merge", pr, "--rebase", "--match-head-commit", head, "--repo", repository])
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
