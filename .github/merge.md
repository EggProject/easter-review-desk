# Merge a pull request

Run the merge script from the repository root with Bun and an authenticated
GitHub CLI that supports rebase merging.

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
5. The script calls `gh pr merge <n> --rebase --match-head-commit <checked-sha>`.
   GitHub refuses the request if the head changed after inspection. A rebase
   merge rewrites the commits with new committer dates so release-please can
   find them after the previous release. The resulting history is linear, and
   release-please builds the changelog from the rebased commits.
6. The script reads back the pull request, requires state `MERGED` and prints
   the resulting commit SHA. Record the checked head SHA, successful CI run
   and resulting commit SHA. If readback fails, inspect the pull request and
   main before taking further action.

```mermaid
flowchart TD
    A[Run the merge script] --> B{Open and MERGEABLE?}
    B -->|No| X[Stop and report the condition]
    B -->|Yes| C{CI passed on the current head?}
    C -->|No| X
    C -->|Yes| D[Request a rebase merge with the checked SHA]
    D -->|Rejected| X
    D -->|Accepted| E{Readback confirms MERGED and a valid resulting SHA?}
    E -->|No| Y[Report the verification failure]
    E -->|Yes| F[Record the CI run and resulting commit SHA]
```

## Automated version pull requests

1. Inspect the release app's pull request from `release-please--branches--main`
   to `main`. Check that the root `package.json`, `.release-please-manifest.json`
   and new `CHANGELOG.md` section agree on the version. Confirm that `bun.lock`
   and the workspace manifests have no changes.
2. On the current head, verify that CI passed the `Check pull request commits`
   step in `gates` and skipped the affected and browser checks.
3. Use your own GitHub CLI credentials and run
   `bun .github/scripts/commits/merge-pr.ts <pr-number>`. The script requires
   a mergeable head and rebase-merges it using the inspected SHA.
4. On the resulting main commit, check the Release workflow and verify that
   the private repository has one `v<version>` tag and one matching release.
   Rerunning Release should leave the same tag and release in place.

## Browser checks

The CI planner compares the checked-out head with its merge base on the fetched
`origin/main` for preplanning, browser selection and package checks. Commit validation
uses the pull request target SHA. Manual runs require a SHA from main history and
use the same main merge base for affected selection.
Each runnable suite has a `browser:<suite>` task in `turbo.json` and a matching test-kit
script. Register new suites with their measured inputs and build prerequisites.

The browser matrix starts alongside the package checks after planning. Each group uses
one pinned container and one Playwright invocation. Failed groups upload traces and
picture differences under `ci-browser-failures-<group>`. The archive groups files by suite.
An empty browser selection starts no browser jobs.
