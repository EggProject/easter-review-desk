# Merge a pull request

Use `mise exec -- bun .github/scripts/commits/merge-pr.ts <pr-number>` from a
clean checkout of freshly fetched main. Install the pinned toolchain and run
`bun install --frozen-lockfile` first. The command uses the authenticated GitHub
CLI. It checks the GitHub Actions results under a machine-local lock. Use this command for every squash, including version PRs.
Direct pushes to main and other merge routes are prohibited.

Before review, make the PR title a Conventional Commit subject that describes
the whole change. Include `!` for a breaking change. The controller passes
the title unchanged as `--subject`, keeping the issue number without appending
a PR number. It sets `--body` to `Pull request #<number>` so GitHub's default
message cannot add branch commits or release directives. Review the title's
type. The controller rejects PR descriptions containing `BEGIN_COMMIT_OVERRIDE`.
[Release-please](https://github.com/googleapis/release-please#readme) can
use such a block in place of the landed message.

## GitHub Actions

1. Use focused local checks only for necessary diagnostics. Complete independent review on the final head.
   Open the PR as a draft. Mark it ready to trigger CI. A push to a ready
   PR replaces its previous run. A draft can have an entirely skipped run.
2. Check the [CI workflow](workflows/ci.yml) and the [run for this PR](https://docs.github.com/en/rest/actions/workflow-runs).
   The plan checks out the exact head with full history. It compares the
   merge base of fetched main and that head. Commit validation uses the
   PR target. The plan selects installation, root checks and browser groups.
3. When installation is required, the gates job uses the frozen lockfile.
   [The hosted runner](scripts/check/hosted.ts) reads `--selection` and runs
   the explicit build closure once. Separate runners execute selected
   package tests, lint, type checks and root checks. Turbo runs tasks
   with [Turbo](https://turborepo.dev/docs/reference/run) using `--only`.
   Every invocation must produce exactly one fresh summary matching the
   planned tasks, with successful execution and no cache hits. Each Vitest
   report must contain exactly the expected files. The planner tests run
   separately in the `ci-affected` root check.
4. The gates job distributes every selected Playwright file once by test count.
   Each job checks its file list and test count. The browser groups download the verified build from the same
   run. They check its revisions and digest before starting Playwright
   in Docker on Linux ARM64. Compare the reports with the matrix, including
   the headed MV3 capture when selected. Include that suite's complete passing
   output and the exact revisions in the PR. Keep failure traces with their
   corresponding workflow run.
5. The merge command checks the latest [workflow run and jobs](https://docs.github.com/en/rest/actions/workflow-jobs)
   for the repository, PR, branch, head and CI path. It requires successful
   `plan`, `gates` and `CI complete` jobs and every declared verification and browser group.
   Require every name in the main ruleset. The three jobs above, `verify (1)` through
   `verify (12)` and `browser (1)` through `browser (16)` are 31 separate required checks.
   A job-level condition skips each unassigned number before allocating a runner.
   Only unassigned numbers may be skipped. Keep the
   configured limits and the required checks in sync.
   It verifies the run again to detect a changed attempt.
   A missing, skipped or unsuccessful selected check stops the merge. Fix failures
   on the PR branch and review any changed inputs. Use the existing GitHub Actions run for the exact revision.
6. Confirm the resulting squash and record the PR head, target, fetched
   main, merge base, controller, Actions URL and resulting commit in the
   issue. The controller stores its report and log under
   `~/.local/state/review-desk/local-ci/<run-id>`. Keep these records.

## Reviewed CI workflow

The trusted controller inspects bare Git history. It checks the candidate's
regular `.github/workflows/ci.yml` file against the SHA-256 pinned in
[the controller](scripts/commits/local-ci-workflow.ts) and rejects the former
`_github/workflows/ci.yml` path. Update the trusted digest through an
independently reviewed authorization before replacing the workflow.

## Controller bootstrap

The transition to Actions requires separate owner authorization for the
specific PR. The old controller rejects the hosted path. Only while fetched
main equals the configured bootstrap revision can the independently reviewed
head act as controller. Verify the successful hosted run first. With explicit
authorization, record the PR number and complete SHA separated by a space in
`~/.local/state/review-desk/local-ci/approved-controller` in the private
state directory. Use a clean checkout of that exact head. Remove the approval
on every exit. Return to trusted main immediately after this one squash.

## Automated version pull requests

A push to main runs [Release](workflows/release.yml) using the release
GitHub App in the upstream repository. The controller verifies the landed layout. Check the hosted run before handling the generated PR.
For a failed release, inspect the existing PR, tag and release before
rerunning the failed hosted job on the same main revision.

Run the same merge command from updated trusted main for the generated
version PR. The inspector checks the pending label, branch, target, title,
App author, branch tip, bot identity and verified GitHub signature.

For generated version PRs the independently reviewed inspector replaces manual
inspection. It permits only a matching SemVer increase in root `package.json`
and `.release-please-manifest.json` and one new matching section above intact
`CHANGELOG.md` history. Changes to `bun.lock`, workspace manifests or any other
path fail. Main must still have the release files used as the candidate's base.

Record the machine inspection with `ci: false`, its evidence path and the
version squash. Confirm that the subsequent Release run publishes the tag
and release at that exact commit.

## Cleanup and recovery

The merge controller releases its lock and private history on success,
failure and handled interruption. Each Actions job uses its own runner.
The gates job removes its transfer file and temporary test configurations.
Each browser job releases its Docker resources after Playwright.

| Entry point | Automatic cleanup | Keep |
| --- | --- | --- |
| `bun run browser <feature>` | The launcher removes its container, builder, cache, own image tag, archive and checkout. A supplied image remains with its caller. The Docker deployment suite also releases its app containers, network, image and test data. | `Browser evidence` contains only new or changed files. Unchanged references stay in the repository. `Browser artifacts` holds Playwright traces and screenshot differences when present. |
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
