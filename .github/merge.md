# Merge a pull request

Use `bun .github/scripts/commits/merge-pr.ts <pr-number>` from a clean checkout
of freshly fetched main. Complete independent review before running it.
Every merge goes through this command. The GitHub UI, direct pushes to main,
manual CLI merges and direct merge API calls are prohibited. GitHub Free
provides no server-side branch protection or rulesets for this private
repository, so restrict merge credentials to the authorized operator.

## Local runner

Run from the owner's trusted Mac shell with Git and full history, Bun, Node
26.13.1, npm and an authenticated GitHub CLI. Run
`bun install --frozen-lockfile` in the trusted checkout for Effect and the
test-kit workspace's pinned release-please 17.12.0. The controller needs read access
to the configured Git origin. Start the existing Docker Desktop installation
for plans that require the pinned commitlint image or browser suites.

Supply `REVIEW_DESK_CI_STATUS_TOKEN` from the owner's secret store with
repository-scoped Commit statuses write permission. The controller uses the
owner's GitHub CLI session for PR reads and merging. Validation gets a
local Git bundle and a private disposable workspace with a fresh home, caches
and GitHub and Docker configuration. Validation subprocesses receive only the
environment they need. The same owner identity runs both phases, so this
boundary prevents credential inheritance and relies on trusted repository code.
It cannot contain hostile code. Candidate processes run as the owner and can
access owner-readable files and local services. Only Docker readiness,
containerized commitlint and browser runs receive the Docker Desktop endpoint.
Hosted job deadlines apply only on Actions. Local runs preserve command
timeouts and stop on interruption.

Before independent review, run
`bun .github/scripts/commits/local-ci.ts <pr-number>` on the final head.
Record its run ID, head, target, fetched main, merge base and controller SHA.
When smoke is selected, put the complete passing output from that diagnostic
in the PR, including the passing headed MV3 capture line. Obtain independent
review of that evidence. The orchestrator then runs the merge command, which
executes the entire gate again including selected smoke. If any input changes,
stop and repeat the diagnostic and review with the new inputs.

1. The script accepts an open, mergeable, non-draft, same-repository PR to main.
   Each read of an otherwise eligible PR retries `UNKNOWN` up to 12 times
   at five-second intervals. The initial read and two rechecks can wait up
   to 180 seconds in total, plus GitHub response time. Every response is
   revalidated. A change to the head SHA, target SHA or head branch requires
   a fresh run. The script records
   the head and target SHAs, fetches main and computes the merge base.
   A machine-local lock serializes merges and release recovery under the
   owner's account.
2. It posts a pending `local-ci` commit status and executes the workflow
   plan, commit check, affected gates and all selected browser groups with
   `CI=true`. Affected selection uses the merge base. Commit validation
   uses the PR target. A required unavailable check stops the merge.
3. Review the retained report, sanitized log and failure artifacts under
   `~/.local/state/review-desk/local-ci`. When the smoke suite is selected,
   include the full passing local output with the headed MV3 check in the PR.
   Record the run ID, head, target, fetched main and merge-base SHAs, results
   and evidence location in the issue. The report and log identify the
   selected candidate workflow path and its verified SHA-256. The status shows
   the outcome for the tested SHA. The merge command requires its own current
   execution.
4. After confirming the successful status, the script rereads the PR and
   main. Rerun the whole command when an input revision changes. The final
   base check is client-side. GitHub enforces the head match in the rebase
   request. Serialize merges across operators to avoid a concurrent main update.
5. The script requires `MERGED` and reads back the resulting commit SHA.
   Record that SHA and the tested head in the issue. Verify the landed tree
   and applicable checks on main before closing. If merge readback or landed
   verification fails, freeze merges while investigating the actual state.
6. After confirming the merge, the script checks the candidate and landed
   release workflow paths. A release failure preserves the merge and the
   successful CI report and status. Exit code 1 indicates a CI, merge or
   merge confirmation failure. Exit code 2 indicates a confirmed merge
   with a release failure. Read `release.log` beside `report.json` for the
   failed phase and exit status or signal.

The standalone `bun .github/scripts/commits/local-ci.ts <pr-number>` command
is for diagnostics. A prior local run, hosted run or commit status supplies
no merge authorization.

## Workflow changes and adoption

The controller recognizes two reviewed candidate layouts during the migration.

| Candidate workflow path | Candidate script directory | Reviewed SHA-256 |
| --- | --- | --- |
| `.github/workflows/ci.yml` | `.github/scripts` | `3b80e2af9e4fd3b50aced1afc5a470d21a229624d47846afe6707a9a78a369b4` |
| `_github/workflows/ci.yml` | `_github/scripts` | `cbba4494382eba884e110e163a1e641687695219276a41c2e9b6bccbacab5278` |

The controller inspects the exact fetched PR head in bare Git history. Exactly
one of the two paths must exist as a tracked regular file. Its bytes must match
the digest for its own path before candidate commands start. All candidate
script invocations use the selected script directory.

The first PR adds support for both pairs and keeps the existing workflow bytes
and directory name. For the second PR, produce the renamed workflow by
replacing the six occurrences of `.github/scripts/` with `_github/scripts/`.
Preserve every other byte, including the final newline. The second PR lands
the rename and retires the old pair. Review and validate each PR independently.
Run both merge commands from freshly fetched trusted main using
`bun .github/scripts/commits/merge-pr.ts <pr-number>`. The controller lives under
`.github` in trusted main for both invocations, including when the candidate
uses `_github`.

For issue 421 only, freeze all other merges. Under the owner's standing
delegation the orchestrator records the actual bootstrap PR number and full
independently reviewed head SHA, separated by one space, in
`~/.local/state/review-desk/local-ci/approved-controller` in the private
directory (mode 0700). Run the diagnostic and normal merge procedure from
a clean checkout of that exact reviewed head. This exception requires fetched
main to equal `249aa1a7b073b249cd8f3177f568111eea1daddb`. Verify the landed
revision, record the authoritative run and resulting main SHA in the issue,
remove the approval file and resume merges from trusted main. Advancing
main disables the exception even if the file is recreated.

## Automated version pull requests

Local release runs only when the landed tree contains
`_github/workflows/release.yml` and lacks `.github/workflows/release.yml`.
The log records a skip in the hosted layout. Both paths, neither path, or a
layout change between the candidate and landed commits stops local release.
The directory rename activates local release for the repository. The merge
that introduces this controller runs through the preceding trusted controller.

The runner uses the owner's existing authenticated GitHub CLI identity and
passes its token through a short-lived private file. The owner needs
permission to create or update the release branch, pull request, labels,
tags and GitHub releases. The pinned CLI targets main with the existing
release configuration and manifest. It runs `github-release` followed by
`release-pr`. A successful no-op is allowed.

Inspect the version pull request from `release-please--branches--main` to
`main`. Check agreement among the root manifest, release manifest and
new changelog section. Confirm that the lockfile and workspace manifests
have no changes. Run the same merge command. The local gate uses the version
PR's commit-only plan with the workflow-pinned commitlint image and the
checkout owner's UID and GID. After a version PR lands, verify the matching
tag, GitHub release and landed version. After an ordinary releasable commit
lands, verify that the version PR opens or updates.

After a release failure, reconcile the tag, GitHub release, version PR and
release labels before recovery. From a clean checkout of freshly fetched
trusted main with the frozen dependencies installed, run
`bun <root>/scripts/commits/local-ci-release.ts`, where `<root>` is the
controller directory, `.github` or `_github`. Recovery uses the same layout
guard and exclusive lock, targets current main and retains a new release log.
It exits 2 on failure. If the controller is forcibly terminated, inspect
the release state and remove its leftover private temporary directory
before recovering.

## Browser checks

Each runnable suite has a `browser:<suite>` task in `turbo.json` and a matching
test-kit script. Register new suites with their measured inputs and build
prerequisites. The workflow groups checks from the affected task graph.
The local runner executes every selected group in order, preserving failed
traces and picture differences by group and suite beside the run report.
An empty browser selection starts no browser jobs.

Rebase merging keeps main linear and gives the landed commits fresh
committer dates for release-please's changelog.
