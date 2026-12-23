# Comparison with the two reference repositories

This file pairs the CI and Turbo settings of the harness reference workflow and the
artifacts reference workflow with the implementation in this repository, and names
the test that proves each case.

## Sources

- Harness reference: `.github/workflows/ci.yml` and `turbo.json` of the
  `harness-remote-control` repository.
- Artifacts reference: `.github/workflows/ci.yml` and `turbo.json` of the
  `mi-artifacts` repository.
- This implementation: `.github/workflows/ci.yml`, `turbo.json`,
  `.github/scripts/config.json`, `.github/scripts/affected/` and `.github/scripts/check/`.

## Pairing

| Part | Harness reference | Artifacts reference | This implementation |
| --- | --- | --- | --- |
| Checkout history | `fetch-depth: 0` | `fetch-depth: 0` and `filter: blob:none` | Planning and gates fetch the full history and blobs for both revisions. Browser jobs use `filter: blob:none`. |
| Comparison range | Base from `git merge-base origin/main HEAD`, then `HEAD~1` | Implicit branch range of `--affected` | The merge base of fetched `origin/main` and the checked-out head, passed through `planner.baseVariable` and `planner.headVariable` |
| Shallow history | Assumed complete | Assumed complete | Refused with a non zero exit before the selection (`git-range.mts`) |
| Selection | `turbo run lint typecheck test build --affected` | `turbo run typecheck lint format test build --affected` | The dry run uses `planner.affectedFlag` and adds `planner.onlyFlag` for browser tasks. The gates job runs explicit task IDs and verifies the Turbo summaries. |
| Task level inputs | Not configured | `futureFlags.affectedUsingTaskInputs: true` with task `inputs` | `futureFlags.affectedUsingTaskInputs: true`; `typecheck`, `lint` and the server test declare the root files they read |
| Dependency install | Once per job, plus `bun install --lockfile-only` for the lock check | Once, unconditionally | Once per job that needs the dependencies, according to the plan |
| Root checks | Unconditional `knip`, prettier and the CI scripts' tests | Unconditional `bun run typecheck:root && bun test test/lint test/hooks` | Changed paths select checks. In `--selection`, only files owned by `ci-affected` run under that check. |
| Lock drift | `bun install --lockfile-only && git diff --exit-code -- bun.lock` | None | `bun install --frozen-lockfile` rejects drift. See `lock.test.ts`. |
| Triggers | `workflow_dispatch` only | `push` on main and `pull_request` | `pull_request` and `workflow_dispatch`, as the owner decided for this repository |

## Faults found in the references and not repeated

Harness reference:

- The comparison falls back to `HEAD~1`, which can omit affected inputs from earlier commits.
- The lock check runs a second Bun install (`bun install --lockfile-only`) in the
  same job.
- `knip`, prettier and the CI scripts' own tests run on every change.
- The browser job installs dependencies a second time in the same workflow.
- A shallow checkout is not refused.

Artifacts reference:

- It runs CI on pushes to main. Here, the release workflow handles that event.
- It installs dependencies unconditionally.
- It runs `--affected` without an explicit base and head, so the comparison
  depends on branch inference.
- It runs the blanket `bun run typecheck:root && bun test test/lint test/hooks`
  step on every pull request.
- It downloads the secret scanner from the network on every run.

## Workflow migration

`files.test.ts` compares a Git history spanning the move to `.github`. It checks
that the earlier discovery settings and input declarations still select the
surviving consumers. It also checks that each file has one owner and that
unclassified paths fail selection in either directory.

## Historical test results

Every observed result below comes from the `bun run test:ci-affected` run of this
change in `packages/test-kit` on 2026-12-14: 21 tests, 21 passed, exit 0.

History:

- Shallow history and a missing base stop with a non zero exit before the
  selection: `select.test.ts`, "stops before selecting on a shallow history" and
  "stops before selecting when the base commit is missing". Observed: passed.
- A detached head gives the same task list: `select.test.ts`, "gives the same task
  list on a detached head". Observed: passed.
- A range of several commits is compared as a whole: `select.test.ts`, "covers the
  whole change range across several commits". Observed: passed.

Root checks:

- A CI workflow or script change selects the selection test itself:
  `select.test.ts`, "selects the root check and no package task for a ci workflow
  change". Observed: passed.
- A root script change selects the root typecheck and lint, and a quality script
  also selects the quality probe: `select.test.ts`, "selects the root checks and no
  package task for a root script change" and "selects the quality probe for a
  quality script change". Observed: passed.
- A root manifest change selects the quality check and no package task, because a
  task input change of the root manifest selects no package task at all:
  `select.test.ts`, "selects the quality check and no package task for a root
  manifest change". Observed: passed.
- A task graph change selects the selection test and every package task, because
  the selection tests read the real task graph: `select.test.ts`, "selects the
  selection test and every package task for a task graph change". Observed:
  passed.
- The path mapping itself: `root-checks.test.ts`, "maps changed root files to the
  checks that read them". Observed: passed.

Selection:

- An MCP change: `select.test.ts`, "selects only the mcp tasks and their
  prerequisites for an mcp change". Observed: passed.
- A contract change: `select.test.ts`, "selects the contract tasks and its
  declared consumers for a contract change". Observed: passed.
- A contract change also selects the tests of its declared consumers, and a
  test-kit change selects the tests of the packages that depend on it:
  `select.test.ts`, "selects the contract tasks and its declared consumers for a
  contract change" and "selects the consumer tests of the packages that depend on
  a test-kit change". Observed: passed.
- A test input outside the package: `select.test.ts`, "selects the test that reads
  a changed test input". Observed: passed.
- A global toolchain file: `select.test.ts`, "selects the package gates that read
  a changed global toolchain file". Observed: passed.
- An evidence-only change: `select.test.ts`, "selects nothing for an evidence-only
  change and needs no dependency install". Observed: passed.
- The fixture builds its workspaces and manifests from the real repository:
  `fixture.test.ts`, "builds the fixture workspaces and their manifests from the
  real repository". Observed: passed.

Lock:

- A stale manifest and lockfile pair fails frozen install and differs after
  regeneration: `lock.test.ts`, "turns a stale manifest and lockfile pair into a
  difference after regeneration". Observed: passed.
- A clean checkout installs frozen, builds the affected task, leaves tracked files
  unchanged and reports the Turbo cache on the repeated run: `lock.test.ts`,
  "installs frozen on a clean checkout, builds the affected task and reuses the
  cache". Observed: passed.

## Historical Actions runs

Both runs below exercised the workflow of this change on GitHub Actions.

- The clean pull request head `aaa4d4fa28bed472407d3fdad517043202f2d336`, run
  49274437474: success. One `bun install --frozen-lockfile`, then four affected
  Turbo runs, each "7 successful, 7 total": `build`, `test`, `typecheck`, `lint`.
- The stale lock probe head `cc0630df9b99a85ac7f788a333018fda7b5b053c`, where a
  manifest version changed without the lock, run 49274818479: failure at the
  install step with `error: lockfile had changes, but lockfile is frozen`, before
  any affected gate ran.
