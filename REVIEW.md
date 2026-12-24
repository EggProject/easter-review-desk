# REVIEW.md

A reviewer walks a pull request in this order. Each step names what to check and what fails the review. The rules behind the checks are in `AGENTS.md`.

## 1. The issue

- The pull request answers exactly one leaf issue and changes only the files that issue's text names. A pull request that mixes two issues, or writes a file the issue does not name, fails.
- Read the issue text before the diff. Its acceptance criteria are the contract.
- The issue starts only after every issue it is blocked by is closed. A pull request for an issue with an open dependency fails.
- The change serves the plan pages and the owner's decisions recorded in the issue. A behaviour that neither the plan, the issue nor the developed application shows fails.

## 2. Packages and their guides

- For every changed package, name the `AGENTS.md` in its root, and its `REVIEW.md` where one exists, and check the change against them. They are binding where they exist.
- The package roots are the ones in the package table of `AGENTS.md`.
- The review names each changed package and the guide that applies to it.

## 3. Files and their responsibilities

- For every changed TypeScript file, name its one responsibility in the review.
- A file that holds two responsibilities is split before approval.
- A change that puts unrelated code into one folder fails, because each package groups its code by responsibility.

## 4. Typed boundaries

- A value that enters the program from outside (parsed JSON, an HTTP body, a message, a file) is narrowed by a type guard or a schema before any field is read.
- A cast such as `as Review` on parsed JSON, an HTTP body or a message fails the review.
- A generic helper keeps its type parameter, and a helper that falls back to `any` fails.
- Concrete example: a request handler parses a body to `unknown` and passes it to `isReview(value): value is Review`. Only after the guard returns true may the code read `value.marks`. A direct cast or an unchecked property read fails.

## 5. New code

- Every new piece of code is justified by the behaviour it delivers. The review names the behaviour for each new file, function and option.
- Needless code is cut back to what the behaviour needs. An abstraction, option or dependency that the delivered behaviour does not need fails.

## 6. Tests and checks

- Check every acceptance criterion against the GitHub Actions results and the supporting evidence. Only run a focused local diagnostic when necessary to resolve a specific question. Never require a full local run.
- The test rules of `AGENTS.md` apply: real behaviour outweighs coverage, smoke and golden tests carry the weight, a browser-checkable function has a real-browser test, and invalid input, boundary values and error handling flows are covered.
- A test that depends on another test's state, the real clock or file order fails.

## 7. Evidence

- Every acceptance criterion is ticked only with its proof: the command, the test or the screenshot that shows it.
- A screenshot is committed in the pull request under `docs/evidence/issue-<number>/` and linked from the issue with a URL pinned to the exact commit. A branch link fails.
- Where a change has a visible result, its screenshots are in the pull request.

## 8. Failed gate walk

- When a gate fails, its cause is fixed, the affected checks are run again, and their output is recorded in the issue.
- The reviewer reads the failed job’s output and verifies the affected checks in GitHub Actions on the corrected head. Missing results or unrecorded output keep the issue open.
- Acceptance criteria are never weakened or changed to make a faulty or partial implementation pass. A criterion changed for that purpose fails the review.

## 9. Closing condition

- An issue is closed only when every acceptance criterion holds and real checks prove it.
- The issue records the work done, the test results and the state of each acceptance criterion.
- A failed check that was not fixed and rerun keeps the issue open.

## 10. Merge

- Require independent review of the final inputs. Confirm the latest GitHub Actions CI for this PR, branch and head passed. Reject workflow path exclusions.
- Check the 36 names required by `main`. Require `plan`, `gates`, `CI complete`, `pull request title`, the three `codeql-` jobs and `bun-audit` to pass. For `verify (1)` through `verify (12)` and `browser (1)` through `browser (16)`, confirm that a job-level `if` skips unassigned numbers before runner allocation. Both `CI complete` and `merge-pr.ts` must match every number to the affected plan, requiring `success` for selected jobs and `skipped` for unselected jobs. Reject missing or mismatched results.
- Match the plan to Turbo summaries, Vitest files, root checks and Playwright files across all browser jobs. If selected, retain the passing `ci-browser-smoke` output including the headed MV3 test in the PR.
- Require `bun .github/scripts/commits/merge-pr.ts <pr-number>` from clean trusted main for a merge by an agent. Verify the workflow digest, tested revisions, Actions URL, merge evidence and squash SHA. Confirm the command used the existing GitHub Actions run. Use [the merge procedure](.github/merge.md).
- Verify the [Release workflow](.github/merge.md#releases) run of the squash. When the push holds a releasable commit, check the new tag at the released SHA and its GitHub release. Reject a version change in `package.json` and a new entry in `CHANGELOG.md`.
- Verify [cleanup and recovery](.github/merge.md#cleanup-and-recovery) for affected entry points on success, failure, interruption and overlapping runs. Require evidence that owned resources are gone, borrowed resources survive, and cleanup errors appear alongside the original failure.
