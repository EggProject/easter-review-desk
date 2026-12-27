# Merge a pull request

Use `mise exec -- bun .github/scripts/commits/merge-pr.ts <pr-number>` from a
clean checkout of freshly fetched main. Install the pinned toolchain and run
`bun install --frozen-lockfile` first. The command uses the authenticated GitHub
CLI. It checks the GitHub Actions results under a machine-local lock. Agents use this command for every squash.
It refuses a PR with the label `path-leak`.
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

1. Open the PR as a draft and keep it a draft until the independent review accepts it; during repairs
   run only what the change affects. A build machine that holds the writer token does it after a commit
   with [the command that shares the results](scripts/check/share-results.ts), before and during the
   review. The reviewer repairs every finding itself, at the root cause. Before the
   review, before `gh pr ready` and before the merge, merge fetched main into the PR branch, also when
   there is no conflict. Then mark the PR ready to trigger CI. A push to a ready PR replaces its previous
   run. A draft can have an entirely skipped run.
2. Check the [CI workflow](workflows/ci.yml) and the [run for this PR](https://docs.github.com/en/rest/actions/workflow-runs).
   The plan checks out the exact head with full history. It compares the
   merge base of fetched main and that head. Commit validation uses the
   PR target. The plan selects installation, root checks and browser groups.
   A push to main runs the same workflow and compares the pushed head with the previous tip of main.
   These runs save the task results for later runs.
3. When installation is required, the gates job uses the frozen lockfile.
   [The hosted runner](scripts/check/hosted.ts) reads `--selection` and runs
   the explicit build closure once. Separate runners execute selected
   package tests, lint, type checks and root checks through
   [Turbo](https://turborepo.dev/docs/reference/run). Every invocation must produce exactly one summary
   with all planned tasks, each with exit code 0. The summary may add only builds that a planned task
   depends on. A result from the cache counts, because the inputs of the task are the same. Pull request
   runs and manual runs read the cache of main and never save one. A result can also come from the remote cache,
   which a build machine filled with [the affected tasks, root checks and browser suites](scripts/check/share-results.ts). Each Vitest report must contain
   exactly the expected files, also when it comes from the cache. The run fails when a changed file that
   selected a test is not an input of its task, or when a lint or typecheck task reads a file outside its
   inputs. Add the named file to `turbo.json`. The planner tests run separately in the `ci-affected` root
   check. The root checks are Turbo tasks too, and every tracked file is an input of them.
4. The gates job takes a selected browser suite over from the remote cache when its key matches and its
   Playwright report names every file of the suite, each test passed. It logs these suites as
   `Browser suites from the shared cache`. When none remains, every browser job is skipped.
   It distributes every file of the remaining suites once by test count.
   Each job checks its file list and test count. The browser groups download the verified build from the same
   run. They check its revisions and digest before starting Playwright
   in Docker on Linux ARM64. Compare the shared suites and the reports of the jobs with the plan,
   including the headed MV3 capture when selected. Include that suite's complete passing
   output and the exact revisions in the PR. The log of the gates job replays the output of a shared suite. Keep failure traces with their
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
   Before the merge, the three lists of the head are empty (check runs of other apps, workflow runs that
   no other run replaced, commit statuses), as the
   [pull-requests skill](../.agents/skills/pull-requests/SKILL.md#merge) says. A PR with the label
   `path-leak` is not merged.
   A missing, skipped or unsuccessful selected check stops the merge. Fix failures
   on the PR branch and review any changed inputs. Use the existing GitHub Actions run for the exact revision.
6. Confirm the resulting squash and record the PR head, target, fetched
   main, merge base, controller, Actions URL and resulting commit in the
   issue. The controller stores its report and log under
   `~/.local/state/review-desk/local-ci/<run-id>`. Keep these records.

## A path of a home folder in the history

The commit-msg hook in [`lefthook.yml`](../lefthook.yml) stops a commit before it exists when a staged
file, a staged file name or the message holds the path of a home folder, such as `/Users/<name>`. `gates`
checks every commit of the PR again, also one that was made without the hook. Both name the place and
never the path. The only pattern is in [`home-folder.mts`](scripts/commits/home-folder.mts). It finds the
home folder of a person on macOS, Linux and Windows, also written with slashes, as a relative path,
encoded as in a web address or with dashes as in the name of a project folder. A placeholder such as
`<name>` and the folder of the GitHub runners do not match.

For a commit that `gates` rejects, a new commit that deletes the path is not enough: rewrite the history of
the branch and push it with `--force-with-lease`. The old commit can stay reachable on GitHub by its SHA,
so report it to the owner.

Another step can still print the path into the public log. `plan` runs before `gates` and prints the name
of a file that it does not know, and the checkout prints the first line of the last commit message. In
these cases, after you rewrite the history, delete the red run with its log: `gh run delete <run-id>`.
Ask the owner for permission first.

The label `path-leak` says that a text of the issue or the PR on GitHub holds such a path. What a person
does then stands in the section
[A path that was sent](../.agents/skills/github-issue-flow/references/rules.md#a-path-that-was-sent-path-leak)
of the skill `github-issue-flow`. The check `pull request title` fails on a path in the title or the
description of a PR before commitlint prints the title.

## A known problem in a package

`bun-audit` checks every package of every lockfile that Git tracks, development tools included. It leaves
out only `docs/prototype/package-lock.json` and names it in its output. It is red for a high or critical
problem, and also when a lockfile could not be checked. When the package registry did not answer, run the
job again. The repair steps are in the [pull request rules](../.agents/skills/pull-requests/SKILL.md).
Only the owner may allow an exception. Each one names a single advisory and is listed in
[the exceptions of the package check](../docs/security/audit-exceptions.md).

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

Every release carries the Chrome extension as `review-desk-chrome-extension.zip`, and the
version in its manifest is the version of the release.
[A plugin of our own](scripts/release/extension-archive.mts) builds it with `bun run zip:extension`.

```mermaid
flowchart TD
    A["Push to main"] --> B{"Does the latest tag have a published release?"}
    B -->|"no, or only a draft"| C["Delete the draft, build the extension from the tag, publish the release with the ZIP"]
    B -->|yes| D{"Is there a releasable commit?"}
    C --> D
    D -->|no| E(["No release"])
    D -->|yes| F["Build and pack the extension with the new version"]
    F --> G{"Is the ZIP there?"}
    G -->|no| H(["The run fails, no tag is pushed"])
    G -->|yes| I["Push the tag, create a draft, upload the ZIP"]
    I --> J(["Publish the release"])
```

When the run fails before the tag, open its log, repair the build of the extension in a pull request
and merge it. The run of that push releases all commits since the latest tag.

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
  tag with the same notes and the ZIP built from the files of the tag. It replaces a draft that
  a stopped upload left. Never delete the tag.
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
