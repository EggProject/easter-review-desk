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

- Every acceptance criterion is backed by a check the reviewer can run.
- The test rules of `AGENTS.md` apply: real behaviour outweighs coverage, smoke and golden tests carry the weight, a browser-checkable function has a real-browser test, and invalid input, boundary values and error handling flows are covered.
- A test that depends on another test's state, the real clock or file order fails.

## 7. Evidence

- Every acceptance criterion is ticked only with its proof: the command, the test or the screenshot that shows it.
- A screenshot is committed in the pull request under `docs/evidence/issue-<number>/` and linked from the issue with a URL pinned to the exact commit. A branch link fails.
- Where a change has a visible result, its screenshots are in the pull request.

## 8. Failed gate walk

- When a gate fails, its cause is fixed, the affected checks are run again, and their output is recorded in the issue.
- The reviewer reads the recorded output and reruns the affected checks where possible. A rerun that was not done, or output that is not recorded, keeps the issue open.
- Acceptance criteria are never weakened or changed to make a faulty or partial implementation pass. A criterion changed for that purpose fails the review.

## 9. Closing condition

- An issue is closed only when every acceptance criterion holds and real checks prove it.
- The issue records the work done, the test results and the state of each acceptance criterion.
- A failed check that was not fixed and rerun keeps the issue open.

## 10. Merge

- If browser selection includes `ci-browser-smoke`, use the single post-review `merge-pr.ts` gate and match its run ID, head, target, fetched main, merge base and controller revision to the reviewed inputs. Require the complete passing local `bun run browser ci-browser-smoke` output in the PR showing that the headed MV3 capture passed. Repeat review on changed inputs. Check observed Playwright suites against the planned groups and Turbo summaries against the explicit task IDs. Chromium reported `Failed to capture tab: image readback failed` in CI, and 275 CI capture probes did not reproduce it, leaving the cause unmeasured. The local controller runs the cart tests when the suite is selected.
- Require `bun _github/scripts/commits/merge-pr.ts <pr-number>` from trusted main. For ordinary PRs review the required local CI results against the exact head and input revisions in the retained report and log. Check the run ID, evidence location, `local-ci` status and resulting main SHA in the issue.
- Confirm that validation subprocesses inherited neither the owner's credentials nor authenticated configuration. GitHub Free cannot enforce this merge path for the private repository. Prohibit manual merges and direct pushes to main. Follow [the merge procedure](_github/merge.md).
- Require independent review for ordinary changes, including changes to the version inspector. For generated version PRs its machine verdict replaces manual inspection. Check the inspection against fetched main, the branch and account bindings before squash, the squash SHAs and the published release and tag at the version SHA. Direct and automatic version PRs must show `ci: false` in the inspection report and have no worker or status publication. A successful discovery with no open version PR ends the run after the first gate.
- Verify the local release result after the merge. If release fails, preserve the successful merge and CI evidence and follow the recovery procedure in the merge guide.
- Verify [cleanup and recovery](_github/merge.md#cleanup-and-recovery) for each affected entry point. Check success, failure, interruption and overlapping runs. Require evidence that owned resources are gone, borrowed resources survive, and cleanup errors appear alongside the original failure.
