# Merge a pull request

Use `mise exec -- bun .github/scripts/commits/merge-pr.ts <pr-number>` from a
clean checkout of freshly fetched main. Install the pinned toolchain and run
`bun install --frozen-lockfile` first. The command uses the authenticated GitHub
CLI. It checks the GitHub Actions results under a machine-local lock. Agents use this command for every squash.
The owner may merge on the GitHub page instead, where the main ruleset requires
the same checks and an up-to-date branch. Direct pushes to main and other merge
routes are prohibited.

Before review, make the PR title a Conventional Commit subject that describes
the whole change. Include `!` for a breaking change. The controller passes
the title unchanged as `--subject`, keeping the issue number without appending
a PR number. It sets `--body` to `Pull request #<number>` so GitHub's default
message cannot add branch commits or release directives. Review the title's
type, because it decides the [version](#releases). The required `pull request title`
check lints it and runs again after a rename. A merge on the GitHub page takes the title
as the squash subject. Leave that subject unchanged in the merge box, because no check
reads an edit made there. A PR from GitHub's Revert button fails this check and `gates`,
because its title and its commit both start with `Revert "`. Run `git revert --no-commit <sha>`
on a branch, commit it as `revert: <subject>` and use the same PR title.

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
   `verify (12)`, `browser (1)` through `browser (16)`, `pull request title`, the three
   `codeql-` jobs of the [CodeQL workflow](workflows/codeql.yml) and `bun-audit` of the
   [audit workflow](workflows/audit.yml) are 36 separate required checks.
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

## A path of a home folder in the history

`gates` rejects a PR when one of its commits adds the path of a home folder, such as
`/Users/<name>`, to a file, to a file name or to its message. Its script names the commit and the file,
never the path. A new commit that deletes the path is not enough: rewrite the history of
the branch and push it with `--force-with-lease`. The old commit can stay reachable on GitHub by its SHA,
so report it to the owner. commitlint rejects such a path in the title of a PR.

Another step can still print the path into the public log. `plan` runs before `gates` and prints the name
of a file that it does not know, the checkout prints the first line of the last commit message, and
commitlint prints a title that it rejects. In these cases, after you rewrite the history or correct the
title, delete the red run with its log: `gh run delete <run-id>`. Ask the owner for permission first.

## A known problem in a production package

`bun-audit` rejects a high or critical problem of a production package in `bun.lock`. Update the package
with `bun audit fix` and review the change of the lockfile. Only the owner may allow an exception with
`--ignore`. The command also fails when the package registry does not answer: then run the job again.

## Reviewed CI workflow

The trusted controller inspects bare Git history. It checks the candidate's
regular `.github/workflows/ci.yml` file against the SHA-256 pinned in
[the controller](scripts/commits/local-ci-workflow.ts) and rejects the former
`_github/workflows/ci.yml` path. A PR that changes the workflow updates the digest too. The
controller on main refuses this PR, so the owner merges it on the GitHub page
or authorizes the [controller bootstrap](#controller-bootstrap).

## Controller bootstrap

The transition to Actions requires separate owner authorization for the
specific PR. The old controller rejects the hosted path. Only while fetched
main equals the configured bootstrap revision can the independently reviewed
head act as controller. Verify the successful hosted run first. With explicit
authorization, record the PR number and complete SHA separated by a space in
`~/.local/state/review-desk/local-ci/approved-controller` in the private
state directory. Use a clean checkout of that exact head. Remove the approval
on every exit. Return to trusted main immediately after this one squash.

## Releases

Every push to main runs [Release](workflows/release.yml), whichever way the PR
was merged. [semantic-release](https://semantic-release.org/)
reads the commits since the latest tag, pushes one tag for all of them and publishes
the GitHub release with its notes. It commits nothing, so main and `package.json`
stay unchanged. The rules are in [.releaserc.json](../.releaserc.json).

| Squash title | Next version after v0.61.1 |
| --- | --- |
| `feat:`, or any type with `!` or a `BREAKING CHANGE:` footer | v0.62.0 |
| `fix:`, `perf:`, `revert:` | v0.61.2 |
| any other type | no release |

To publish 1.0.0, remove the `breaking` rule in the PR that carries the breaking change.

- A run that finds a newer main stops without a release. The run of the newer push
  releases both commits.
- A run that stopped between the tag and the release is repaired by its rerun or by the
  next push. The step before semantic-release publishes the missing release of the latest
  tag with the same notes. Never delete the tag.
- A run that passes its time limit is cancelled. Rerun it when it belongs to the tip of main.
- semantic-release also pushes a small `refs/notes/semantic-release-<tag>` ref for each tag.
- A skip marker such as `[skip ci]` in a squash message suppresses the run. Start Release
  by hand on main, or leave the commits to the next push.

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
