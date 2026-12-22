# Merge a pull request

Use `REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)" bun _github/scripts/commits/merge-pr.ts <pr-number>` from a clean checkout
of freshly fetched main. Complete independent review of ordinary PRs before running it.
Every merge goes through this command. The GitHub UI, direct pushes to main,
manual CLI merges and direct merge API calls are prohibited. GitHub Free
provides no server-side branch protection or rulesets for this private
repository, so restrict merge credentials to the authorized operator.

The controller squash-merges every PR, including version PRs. This keeps
main linear without replaying individual commits. GitHub can mark a PR
mergeable yet decline to rebase it, as happened on #434 after a merge from
main resolved conflicts. Update pushed branches by merging main into them.
Never force-push.

Before review, make the PR title a Conventional Commit subject that describes
the whole change. Include `!` for a breaking change. The controller passes
the title unchanged as `--subject`, keeping the issue number without appending
a PR number. It sets `--body` to `Pull request #<number>` so GitHub's default
message cannot add branch commits or release directives. Review the title's
type. The controller rejects PR descriptions containing `BEGIN_COMMIT_OVERRIDE`.
[Release-please](https://github.com/googleapis/release-please#readme) can
use such a block in place of the landed message.

## Local runner

Run from the owner's trusted Mac shell with Git and full history, mise and an
authenticated GitHub CLI. Run every command through `mise exec --`, so Node
26.13.1 with its npm and Bun 1.4.5 come from the root `mise.toml`. Run
`bun install --frozen-lockfile` in the trusted checkout for Effect and the
test-kit workspace's pinned release-please 17.12.0. The controller needs read access
to the configured Git origin. Start the existing Docker Desktop installation
for plans that require the pinned commitlint image or browser suites.

For ordinary PRs the authenticated account needs Commit statuses write permission
for this repository. The shell supplies `REVIEW_DESK_CI_STATUS_TOKEN` for one
command. The controller reads it from the environment and uses the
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

For ordinary PRs, run focused checks and obtain independent review of the
final changes. Repeat review if the inputs change. After approval, run
`merge-pr.ts` once from trusted main. It runs the full local CI gate,
including headed smoke when selected. Skip standalone `local-ci.ts` and
separate smoke runs in the normal review and merge procedure.

Git reference reads use the result of a single Git command. The controller retries read-only GitHub CLI queries
after 5, 15 and 30 seconds for the GraphQL server error
`Something went wrong while executing your query`, HTTP 5xx or connection
failures. Other errors stop the read immediately. The controller never
retries a merge, status write or release publication.

For ordinary PRs the merge proceeds as follows.

1. The script accepts an open, mergeable, non-draft, same-repository PR to main.
   Each read of an otherwise eligible PR retries `UNKNOWN` up to 12 times
   at five-second intervals. An unknown result at the title read triggers
   another mergeability check. A version PR has an additional pre-squash
   read with the same retry limit. A change to the head SHA or head branch
   requires a fresh run. The script records
   the initial target separately from the target at mergeability, fetches
   main and computes the merge base. For ordinary PRs the trusted checkout
   may match the initial target even when main advances during polling.
   A machine-local lock serializes merges and release recovery under the
   owner's account. An exclusive SQLite transaction on `merge.sqlite`
   protects ownership changes and ends automatically on process exit.
   The controller atomically renames a complete PID file to `merge.lock`
   and unlinks it on release. A live owner blocks another run. Recovery
   requires the operating system to confirm that the PID is gone. For
   older PID directories the sole regular marker's name and contents
   must match before the whole directory can be moved aside.
   Empty legacy locks and unrecognized markers block acquisition. Before
   removing an empty legacy directory manually, confirm that no CI, merge
   or release recovery process is running under the account. If uncertain,
   leave the lock in place.
2. It posts a pending `local-ci` commit status and executes the workflow
   plan, commit check, affected gates and all selected browser groups with
   `CI=true`. Affected selection uses the merge base. Commit validation
   uses the PR target. A required unavailable check stops the merge.
3. Use the report, sanitized log and any failure artifacts from that same
   merge run under `~/.local/state/review-desk/local-ci`. Match the head,
   target, fetched main, merge base and controller SHAs to the reviewed inputs.
   Record these revisions, the run ID, results and evidence location in the
   issue. When smoke is selected, include the run ID, revisions and complete
   passing `bun run browser ci-browser-smoke` output in the PR, including
   the headed MV3 capture line. The report and log identify the selected
   workflow path and its verified SHA-256. The status identifies the tested SHA.
4. After confirming the successful status, the script rereads the PR and
   main. An ordinary PR can proceed when main advances during the run,
   including between the initial PR read and fetch. The report retains
   the original test inputs. A conflict stops the merge. The final title
   read must still target main and match the tested head and source branch. The controller checks
   the complete squash message with strict commitlint from trusted main.
   GitHub enforces the tested head with `--squash --match-head-commit <full-sha>`.
   A failed merge stops the command without trying
   another method.
5. The script requires `MERGED` and reads back the resulting commit SHA.
   Record that SHA and the tested head in the issue. Verify the landed tree
   and applicable checks on main before closing. If merge readback or landed
   verification fails, freeze merges while investigating the actual state.
6. After confirming the merge, the script checks the candidate and landed
   release workflow paths. A release failure preserves the merge and the
   successful CI report and status. Exit code 1 indicates failure before the first confirmed merge.
   Any subsequent failure exits 2, including a failed version inspection. Read `release.log` beside `report.json` for the
   failed phase and exit status or signal.

The standalone `REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)" bun _github/scripts/commits/local-ci.ts <pr-number>` command
is optional for troubleshooting. A prior local run, hosted run or commit status supplies
no merge authorization.

## Reviewed CI workflow

The trusted controller inspects the exact fetched PR head in bare Git
history. It requires `_github/workflows/ci.yml` as a tracked regular file
with SHA-256 `ac4ed3f665ef145485b0e820c63f86a8d65c85c4028addef81d636ef010fac37`.
A candidate that contains the hosted CI path `.github/workflows/ci.yml`
fails, including when both workflow files exist. The controller verifies
the workflow before executing candidate scripts under `_github/scripts`.

Workflow changes require two independently reviewed pull requests through
the trusted merge route. First authorize the new path and digest while
keeping the current workflow and scripts in place. Then apply the reviewed
workflow change and retire the superseded acceptance. Use the controller
on freshly fetched trusted main for each merge.

## Historical controller bootstrap

For issues 421 and 481 only, freeze all other merges. Under the owner's standing
delegation the orchestrator records the actual bootstrap PR number and full
independently reviewed head SHA, separated by one space, in
`~/.local/state/review-desk/local-ci/approved-controller` in the private
directory (mode 0700). Run the diagnostic and normal merge procedure from
a clean checkout of that exact reviewed head. This exception requires fetched
main to equal `8e57efe5a7b50270ab4e1d44f51b721094cf6f12`, the main that issue 481 started from. Verify the landed
revision, record the authoritative run and resulting main SHA in the issue,
remove the approval file and resume merges from trusted main. Advancing
main disables the exception even if the file is recreated.

## Automated version pull requests

Local release runs only when the landed tree contains
`_github/workflows/release.yml` and lacks `.github/workflows/release.yml`.
The log records a skip in the hosted layout. Both paths, neither path, or a
layout change between the candidate and landed commits stops local release.
The merge that moved the workflows activated local release for the repository
through the preceding trusted controller. Subsequent merges run local CI and
release from the controller under `_github`.

The runner uses the owner's existing authenticated GitHub CLI identity and
passes its token through a short-lived private file. The owner needs
permission to create or update the release branch, pull request, labels,
tags and GitHub releases. For an ordinary merge the
[pinned CLI](https://github.com/googleapis/release-please/blob/v17.12.0/docs/cli.md)
runs `github-release` then `release-pr` against main with the repository config
and manifest. The same lock covers the entire [release lifecycle](https://github.com/googleapis/release-please#whats-a-release-pr).

The controller queries [open PRs by head branch](https://cli.github.com/manual/gh_pr_list)
after `release-pr`, including an unchanged PR. An empty result succeeds.
Ambiguous results and query failures stop the run. Only a mergeable, non-draft
PR from this repository's `release-please--branches--main` to main with
`autorelease: pending` and title `chore(main): release <version>` qualifies.

The [pinned CLI implementation](https://github.com/googleapis/release-please/blob/v17.12.0/src/bin/release-please.ts)
prints [created or updated PRs](https://github.com/googleapis/release-please/blob/v17.12.0/src/manifest.ts).
An unchanged PR can yield an empty array, and the
[returned objects](https://github.com/googleapis/release-please/blob/v17.12.0/src/github-api.ts)
omit the head SHA. Before inspection and again before squash, the controller
checks the live branch SHA against the PR head through [GraphQL](https://cli.github.com/manual/gh_api).
Both the PR author and the head commit's GitHub-linked committer must match
the authenticated release account. Use that same account for recovery and
direct version merges. Commit attribution alone cannot prove who pushed a ref.

For generated version PRs the independently reviewed inspector replaces manual
inspection. It permits only a matching SemVer increase in root `package.json`
and `.release-please-manifest.json` and one new matching section above intact
`CHANGELOG.md` history. Changes to `bun.lock`, workspace manifests or any other
path fail. Main must still have the release files used as the candidate's base.

The trusted controller keeps the original lock and fetches the version head
and main into bare history. Main must match the confirmed squash SHA.
The controller reuses the clean, pinned main checkout by default.
If the ordinary squash changed `_github/scripts`, `commitlint.config.mjs`,
`bun.lock`, or the root or test-kit manifest, the controller loads the
confirmed squash in a private checkout with frozen dependencies and install
scripts disabled. It never loads code from the version branch.
The inspection has its own run ID, log and report with `ci: false`. There is
no CI worker, commit check job, container or CI status.
The controller checks the squash message with strict commitlint and rechecks
identity, metadata, revisions and main before [squashing the exact head](https://cli.github.com/manual/gh_pr_merge)
with the PR title. The lock cannot exclude another machine and main can still
move between the check and squash. Serialize operators across machines.

A directly supplied version PR follows the same path against trusted main. After
one confirmed version squash the controller runs only `github-release`.
It verifies the [published release and tag commit](https://github.com/octokit/graphql-schema/blob/master/schema.graphql)
through [GitHub GraphQL](https://cli.github.com/manual/gh_api)
and [remote tag](https://git-scm.com/docs/git-ls-remote) against the expected
version and landed SHA. Record the ordinary CI evidence when applicable,
the inspected revisions, inspection run ID and evidence path, merge SHAs and the verified release URL in the issue.

On exit 2 preserve all available evidence and reconcile GitHub state including release labels.
From clean, freshly fetched trusted main with frozen dependencies run
`bun _github/scripts/commits/local-ci-release.ts`. Recovery takes the same lock
and layout checks and retains a new release log. A version squash at the tip
resumes publication only. An already published matching release needs no write.
A wrong tag target stops recovery. For an ordinary tip the controller repeats
the release phases and discovers the current open PR again.
It exits 2 on failure. If the controller is forcibly terminated, inspect
the release state and remove its leftover private temporary directory
before recovering. Use the recovery command after a confirmed merge with exit
code 2.

## Browser checks

Each runnable suite has a `browser:<suite>` task in `turbo.json` and a matching
test-kit script. Register new suites with their measured inputs and build
prerequisites. The workflow groups checks from the affected task graph.
For candidates with `scripts/browser/prebuild.ts`, the controller passes the distinct
suite names to one prebuild after verifying the selected builds. It uses
`--built-web` and `REVIEW_DESK_EXTENSION_EXIT=0` only for products already built
by those gates. Each browser job verifies its copies of `apps/web/dist`,
`apps/extension/.output` and `dist/browser` before setting `REVIEW_DESK_PREBUILT=1`.
The controller runs the remaining gates
alongside browser jobs. Package tests run concurrently. The final selection lists
exact test files and their changed inputs. Check the per-owner Vitest reports
against this list. Missing, duplicate or unexpected files fail the run.
The separate `ci-affected` check owns selected planner files. Build inputs
exclude unit test files. The test-kit build also excludes its
CI, integration and unit test directories so changing those files alone does not trigger
downstream package tests.

All selected browser groups run together, up to four groups. When a slot opens, the runner starts
`theme-screens`, if selected, in one Docker job with Playwright fully parallel. It checks every report and rejects duplicate test IDs across shards.
Other suites and the separate headed smoke use the shared Playwright settings.
Set `planner.themeScreenShards` in the trusted `_github/scripts/config.json` to a
positive integer. Keep `controller.themeScreenFiles` in sync with all theme spec files.
The controller verifies the complete file set across the reports. The runner waits for
the matrix before headed smoke and keeps failed
traces and picture differences by group and suite beside the run report.
An empty browser selection starts no browser jobs.

## Cleanup and recovery

The merge gate and standalone diagnostics share the same cleanup in
`local-ci-workflow.ts` and `local-ci.ts`. On success, failure and handled
interruption, wait for the command groups and their cleanup before deleting
any private checkout. The controller checks cleanup before publishing success.
Do not start a second complete CI run.

| Entry point | Automatic cleanup | Keep |
| --- | --- | --- |
| `merge-pr.ts` and `local-ci.ts` | Each build removes its [private Buildx builder](https://docs.docker.com/build/builders/drivers/docker-container/) and cache. The controller removes its temporary image tag after the last group and headed smoke. It deletes the private checkouts, installed dependencies and build copies. | Run report, log, failure traces, picture differences and the required PR output |
| `bun run browser <feature>` | The launcher removes its container, builder, cache, own image tag, archive and checkout. A supplied image remains with its caller. The Docker deployment suite also releases its app containers, network, image and test data. | `Browser evidence` contains only new or changed files. Unchanged references stay in the repository. `Browser artifacts` holds Playwright traces and screenshot differences when present. |
| Automatic release and `local-ci-release.ts` | The release step removes its private credential file, installation and temporary checkout, including on interruption. | Release log, inspection, published tags and releases |
| Deployment builds and tests | Follow the [deployment package guide](../apps/deploy/AGENTS.md) for private test stacks and package builds. | Operator deliverables, live services and data |

Standalone runs use [Playwright's `--trace retain-on-failure`](https://playwright.dev/docs/test-cli)
unless a trace mode is supplied. The launcher replaces any standalone `--output <dir>`
or `--output=<dir>` with a private container path. On the host use the printed
`Browser artifacts` path for `trace.zip` and `*-diff.png` files.

When a step and cleanup both fail, record both errors. A hard kill or an
unavailable engine may require manual recovery. Use the affected run's
`run.log` or standalone output and the exact names printed there. Confirm that
the run and its consumers have finished. Never inspect other terminals or
sessions. Never clear a shared cache, run a global prune or change the active builder.

- For an interrupted browser image build, match the generated
  `review-desk-test:<uuid>` tag, the `review-desk-test=<uuid>` label and the
  engine ID from the log. Inspect only this tag with `docker image inspect <tag>`.
  For a confirmed leftover use `docker image rm --no-prune <tag>`. This also
  applies to a previous controller that received the image from the new launcher.
  Keep any borrowed tag or image with uncertain ownership.
- For a deployment test network, use the exact label logged before creation with
  [`docker network ls --no-trunc --filter label=<key=value>`](https://docs.docker.com/reference/cli/docker/network/ls/).
  Check its recorded name and full ID if available. Remove only an unambiguous,
  unused match with [`docker network rm <full-id>`](https://docs.docker.com/reference/cli/docker/network/rm/).
- For a builder with its recorded private configuration still available, run
  `BUILDX_CONFIG=<exact-path> docker buildx rm <exact-builder>`
  [without keeping state](https://docs.docker.com/reference/cli/docker/buildx/rm/).
  If configuration is gone, verify the recorded builder's specific BuildKit
  container and mounted state volume by name and inspection. Only remove verified
  stopped private containers, then their own volumes and networks by exact ID or name.
  Report a live or unverified resource. Do not remove shared infrastructure images.
- After copying required evidence into the issue's evidence directory, use the
  [clean skill](../.agents/skills/clean/SKILL.md) to verify and remove your own
  temporary outputs and clean completed worktrees. Include delegated work.
  Preserve local edits and any resource still needed. Record the exact path
  or identifier and reason for each leftover.
