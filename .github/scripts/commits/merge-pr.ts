import { localCi } from "./local-ci.ts"
import { gh, ghJson, prNumber, record, repository, sha } from "./local-ci-status.ts"

try {
  const pr = prNumber(process.argv.slice(2), "merge-pr")
  await localCi(pr, ({ head, runId, evidence }) => {
    console.log(`PR #${pr} is MERGEABLE at ${head}; local CI ${runId} passed. Evidence: ${evidence}`)
    gh(["pr", "merge", pr, "--rebase", "--match-head-commit", head, "--repo", repository])
    const merged = ghJson(["pr", "view", pr, "--repo", repository, "--json", "state,mergeCommit"])
    if (!record(merged) || merged.state !== "MERGED" || !record(merged.mergeCommit)) {
      throw new Error(`could not confirm PR #${pr} is MERGED with a resulting commit`)
    }
    console.log(`PR #${pr} merged as ${sha(merged.mergeCommit.oid, "resulting commit")}`)
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
