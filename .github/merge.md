# Merge a pull request

Use `bun .github/scripts/commits/merge-pr.ts <pr-number>` from a clean checkout
of freshly fetched main. Complete independent review before running it.
Every merge goes through this command. The GitHub UI, direct pushes to main,
manual CLI merges and direct merge API calls are prohibited. GitHub Free
provides no server-side branch protection or rulesets for this private
repository, so restrict merge credentials to the authorized operator.

## Local runner

Run from the owner's trusted Linux shell with full Git history, Bun, Node
26.13.1 and an authenticated GitHub CLI. Origin must point to this repository.
Provision a separate non-root Linux account for validation. Install Bun, Node,
npm, Git, GNU core utilities and Docker CLI on its system path. Start that
account's rootless Docker daemon on its standard per-user socket. Grant the
owner noninteractive sudo access as that account and keep the worker out of
privileged groups. Keep the controller checkout, GitHub configuration and
credential files private to the owner. Set `REVIEW_DESK_CI_USER` to that account
and supply `REVIEW_DESK_CI_STATUS_TOKEN` from the owner's secret store with
repository-scoped Commit statuses write permission. The GitHub CLI session
used for PR reads and merging stays with the owner. The worker receives a
credential-free Git bundle and a fresh home, caches and Docker configuration.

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
When it changes, independently review the workflow, orchestration and updated
digest together. Require parity tests for each changed command, condition or
browser step. Freeze merges during the transition. Obtain explicit owner
authorization scoped to the transition PR and its final head SHA, and run
the full gate with the independently reviewed controller from a clean
checkout of that exact head. The owner records the PR number and full head
SHA on one line, separated by a space, in `approved-controller` inside the
private evidence directory. Remove the authorization after the transition.
Apply the same process for the first adoption.
The authorized bootstrap PR goes through the new merge command. Resume
normal merges from trusted main after independently verifying the landed
revision and recording the exact head, run ID and resulting main SHA.

## Automated version pull requests

Inspect the release app's pull request from `release-please--branches--main`
to `main`. Check agreement among the root manifest, release manifest and
new changelog section. Confirm that the lockfile and workspace manifests
have no changes. Run the same merge command. The local gate uses the version
PR's commit-only plan with the workflow-pinned commitlint image. Rootless
Docker maps the container's user to the unprivileged checkout owner. After landing,
verify the Release workflow, the matching version tag and release. Hosted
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
