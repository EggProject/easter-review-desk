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
`bun install --frozen-lockfile` in the trusted checkout for Effect. The controller needs read access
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
   It records the head and target SHAs, fetches main and computes the merge
   base. A machine-local lock serializes runs under the owner's account.
2. It posts a pending `local-ci` commit status and executes the workflow
   plan, commit check, affected gates and all selected browser groups with
   `CI=true`. Affected selection uses the merge base. Commit validation
   uses the PR target. A required unavailable check stops the merge.
3. Review the retained report, sanitized log and failure artifacts under
   `~/.local/state/review-desk/local-ci`. When the smoke suite is selected,
   include the full passing local output with the headed MV3 check in the PR.
   Record the run ID, head, target, fetched main and merge-base SHAs, results
   and evidence location in the issue. The status shows the outcome for the
   tested SHA. The merge command requires its own current execution.
4. After confirming the successful status, the script rereads the PR and
   main. Rerun the whole command when an input revision changes. The final
   base check is client-side. GitHub enforces the head match in the rebase
   request. Serialize merges across operators to avoid a concurrent main update.
5. The script requires `MERGED` and reads back the resulting commit SHA.
   Record that SHA and the tested head in the issue. Verify the landed tree
   and applicable checks on main before closing. If merge readback or landed
   verification fails, freeze merges while investigating the actual state.

The standalone `bun .github/scripts/commits/local-ci.ts <pr-number>` command
is for diagnostics. A prior local run, hosted run or commit status supplies
no merge authorization.

## Workflow changes and adoption

The controller pins the reviewed SHA-256 of `.github/workflows/ci.yml`.
For future changes use two independently reviewed PRs. First land a controller
that supports the current and proposed exact digests and their corresponding
commands, conditions and browser steps. Test both under the current gate.
Then land the workflow change and retire the old digest in the second PR.
Run both merge commands from freshly fetched main.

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

Inspect the release app's pull request from `release-please--branches--main`
to `main`. Check agreement among the root manifest, release manifest and
new changelog section. Confirm that the lockfile and workspace manifests
have no changes. Run the same merge command. The local gate uses the version
PR's commit-only plan with the workflow-pinned commitlint image and the
checkout owner's UID and GID. After landing, verify the Release workflow,
the matching version tag and release. Hosted
release execution remains subject to Actions availability.

## Browser checks

Each runnable suite has a `browser:<suite>` task in `turbo.json` and a matching
test-kit script. Register new suites with their measured inputs and build
prerequisites. The workflow groups checks from the affected task graph.
The local runner executes every selected group in order, preserving failed
traces and picture differences by group and suite beside the run report.
An empty browser selection starts no browser jobs.

Rebase merging keeps main linear and gives the landed commits fresh
committer dates for release-please's changelog.
