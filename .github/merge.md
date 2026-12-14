# Merge a pull request

Run the merge script from the repository root with Bun and an authenticated
GitHub CLI that supports an explicit empty merge body.

1. Make the pull request ready for review and complete review.
2. Run `bun .github/scripts/commits/merge-pr.ts <pr-number>`. Every pull request
   goes through this script. For an automated version pull request, complete the
   release procedure below before running the script.
3. The script reads `state`, `mergeable` and `headRefOid` from `gh pr view`. It
   requires `OPEN` and `MERGEABLE`, then looks up the latest pull request run
   of `ci.yml` for that head. It verifies that the run's `headSha` matches,
   the run completed successfully, and the commit check passed.
4. If the script stops before merging, resolve the reported condition and
   rerun it. When a new commit arrives, wait for CI to pass for that commit
   before rerunning the script.
5. The script calls `gh pr merge <n> --merge --body "" --match-head-commit <checked-sha>`.
   The merge commit keeps the contributor commits in history. GitHub refuses
   the request if the head changed after inspection. The explicit empty body
   keeps the pull request title from becoming a duplicate changelog entry.
6. The script reads back the merge commit and verifies its body is empty. Record
   the checked head SHA, successful CI run and merge commit SHA. If readback
   fails, inspect the pull request and merge commit before taking further action.

```mermaid
flowchart TD
    A[Run the merge script] --> B{Open and MERGEABLE?}
    B -->|No| X[Stop and report the condition]
    B -->|Yes| C{CI passed on the current head?}
    C -->|No| X
    C -->|Yes| D[Request a merge with the checked SHA and an empty body]
    D -->|Rejected| X
    D -->|Merged| E{Readback confirms an empty body?}
    E -->|No| Y[Report the verification failure]
    E -->|Yes| F[Record the CI run and merge commit]
```

## Automated version pull requests

E09-04 owns the procedure for automated version pull requests. Follow its
release checks and merge instructions. [Release issue #82](https://github.com/EggProject/easter-review-desk-mcp/issues/82)
