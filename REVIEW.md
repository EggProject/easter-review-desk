# REVIEW.md

A reviewer walks a pull request in this order. Each step names what to check and what fails the review. The rules behind the checks are in `AGENTS.md`.

## 1. The issue

- The pull request answers exactly one leaf issue and changes only the files that issue's text names. A pull request that mixes two issues, or writes a file the issue does not name, fails.
- Two issues that run at the same time may write the same file. A pull request that writes the same function, or makes the same decision, as the pull request of such a parallel issue fails: a blocked-by edge has to order the two issues. The pull request that merges second has merged main and passed its tests on the result.
- Read the issue text before the diff. Its acceptance criteria are the contract.
- The issue starts only after every issue it is blocked by is closed. A pull request for an issue with an open dependency fails.
- Check the change against the approved [OpenSpec](openspec/changes/modernize-review-desk/), [product documentation](docs/product/), recorded owner decisions and developed application. Reject unsupported behaviour.

## 2. Packages and their guides

- For every changed package, name the `AGENTS.md` in its root, and its `REVIEW.md` where one exists, and check the change against them. They are binding where they exist.
- The package roots are the ones in the package table of `AGENTS.md`.
- The review names each changed package and the guide that applies to it.
- Identify which screens and access paths have migrated. The released clients
  retain React, shared shadcn controls and the extension API key flow until
  their replacements land. Preserve the original pictures and
  decisions. Check each migrated control in its own shared Effect UI package.
  At final cutover reject React, shadcn, their adapters or plugins in either
  client, translations or build. Check that both clients ship only EggProject.
  Verify it from first paint in light and dark modes, in Hungarian and English,
  including the installed Desk. Keep the web language and mode controls.
  Reject a visible, focusable or accessible theme picker.
- Check the [extension access rules](apps/server/AGENTS.md#extension-access-after-migration)
  before implementation. Reject a separate language scope, silently expanded
  permissions, general preferences access or a fallback to an old key.
  Verify that updating preserves the saved address and other clients' keys.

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

- While the pull request is a draft, review the diff and run focused tests of the changed behaviour.
- Before the merge, check every acceptance criterion against the GitHub Actions results of the ready pull request and the supporting evidence. Never require a full local run.
- The test rules of `AGENTS.md` apply: real behaviour outweighs coverage, smoke and golden tests carry the weight, a browser-checkable function has a real-browser test, and invalid input, boundary values and error handling flows are covered.
- A test that depends on another test's state, the real clock or file order fails.

## 7. Evidence

- Every acceptance criterion is ticked only with its proof: the command, the test or the screenshot that shows it.
- A screenshot is committed in the pull request under `docs/evidence/issue-<number>/` and linked from the issue with a URL pinned to the exact commit. A branch link fails.
- Where a change has a visible result, its screenshots are in the pull request.

## 8. Failed gate walk

- When a gate fails, its cause is fixed, the affected checks are run again, and their output is recorded in the issue.
- While the pull request is a draft, the reviewer checks a repair with its diff and focused tests. Before the merge, the reviewer reads the output of every failed job and verifies the affected checks in GitHub Actions on the corrected head. Missing results or unrecorded output keep the issue open.
- Acceptance criteria are never weakened or changed to make a faulty or partial implementation pass. A criterion changed for that purpose fails the review.

## 9. Closing condition

- An issue is closed only when every acceptance criterion holds and real checks prove it.
- The issue records the work done, the test results and the state of each acceptance criterion.
- A failed check that was not fixed and rerun keeps the issue open.

## 10. Merge

- The independent review looks at the changes of the draft pull request. Before the merge, confirm the latest GitHub Actions CI on the head of the ready pull request for this PR, branch and head. A merge of the base branch without a conflict leaves the accepted review valid; a resolved conflict or any other change of content gets a new review. Reject workflow path exclusions.
- Check the 36 names required by `main`. Require `plan`, `gates`, `CI complete`, `pull request title`, the three `codeql-` jobs and `bun-audit` to pass. For `verify (1)` through `verify (12)` and `browser (1)` through `browser (16)`, confirm that a job-level `if` skips unassigned numbers before runner allocation. Both `CI complete` and `merge-pr.ts` must match every number to the affected plan, requiring `success` for selected jobs and `skipped` for unselected jobs. Reject missing or mismatched results.
- Match the plan to Turbo summaries, Vitest files, root checks and Playwright files across the shared suites named in the `gates` log and all browser jobs. A task result from the Turbo cache counts, because the inputs of the task are the same. If selected, retain the passing `ci-browser-smoke` output including the headed MV3 test in the PR. The `gates` log holds the output of a shared suite.
- Require `bun .github/scripts/commits/merge-pr.ts <pr-number>` from clean trusted main for a merge by an agent. Verify the workflow digest, tested revisions, Actions URL, merge evidence and squash SHA. Confirm the command used the existing GitHub Actions run. Use [the merge procedure](.github/merge.md).
- Verify the [Release workflow](.github/merge.md#releases) run of the squash. When the push holds a releasable commit, check the new tag at the released SHA and its GitHub release. Reject a version change in `package.json` and a new entry in `CHANGELOG.md`.
- Verify [cleanup and recovery](.github/merge.md#cleanup-and-recovery) for affected entry points on success, failure, interruption and overlapping runs. Require evidence that owned resources are gone, borrowed resources survive, and cleanup errors appear alongside the original failure.
