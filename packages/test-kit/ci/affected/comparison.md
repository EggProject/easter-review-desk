# Comparison with the two reference repositories

This file pairs the CI and Turbo settings of the harness reference workflow and the
artifacts reference workflow with the implementation in this repository, and names
the test that proves each case.

## Controls for each workspace split

Fix the expectations from the imported modules and the files each test reads
before inspecting the selection. Run the same edit on both sides of the move.
In the small Git fixture each client has one `test/capture/client.test.ts`
file and one browser suite. The web client uses `inbox` and the extension uses
`extension-capture`. Both import the dialog in `ui-dialog`. Its button starts
in that package and then moves to `ui-button`. The unrelated control is
`apps/deploy/test/control.test.ts` and its browser suite is `docker-deploy`.

| Changed input in the fixture | Expected files and browser suites | Must stay out |
| --- | --- | --- |
| The button imported by the dialog | Both client tests, inbox, extension-capture | Deploy control, docker-deploy |
| The button stylesheet imported through the dialog | Both client tests, inbox, extension-capture | Deploy control, docker-deploy |
| A runtime catalogue read by the button | Both client tests, inbox, extension-capture | Deploy control, docker-deploy |
| The client settings before and after the move | Both client tests, inbox, extension-capture | Deploy control, docker-deploy |
| The inbox screen alone | Web client test, inbox | Extension client test, extension-capture, deploy control, docker-deploy |

Quality applies to all five rows. A common prerequisite build must not add
a second browser suite. Record the input, test file and task together. Compare
the plan and the executed files separately against the list above. A cache hit
must restore its declared output. Report it separately from a new run or a skip.

In the application, the web dialog imports the button and the extension
options page imports it directly. The fixture exercises the additional hop
in both clients. For the migration control, change
`apps/server/src/storage/migrations/review.ts`,
`apps/server/src/reviews/intake/save.ts` and the media location in
`apps/server/config.json` together. The server tests include
`test/storage/migrations.test.ts`, `test/runtime/migrations.test.ts`,
`test/storage/dialects.test.ts` with its golden file and
`test/reviews/intake/video.test.ts`. Check the backup command in
`apps/deploy/test/compose/nas-model.test.ts`. Neither the local compose
model nor the Postgres version test reads that server setting. Check the
server-restart and docker-deploy suites for persistence. The NAS model tests
the backup command. A restore with Restic belongs to the separate
`test:docker` integration run.

The controls in `turbo-inputs.test.ts` run all five edits before and after the
move. The cold run produces labels for the button, dialog and both clients,
plus the two test outputs. Once the files are deleted, the unchanged run
must restore all four builds and the extension test. The web test runs again
because it disables caching. A catalogue change must update all six outputs.
The deploy task stays out of all three runs.

The application controls in `ci/browser/select.test.ts` keep an independent
list of excluded suites. Both stylesheets and the Hungarian catalogue reach
40 suites. A button edit reaches 39. The review screen reaches 17. The
extension flow settings reach only `extension-flows`, `i18n-screens` and
`theme-screens`. The migration and save edit reaches 42 suites, adding the
server settings brings in `image-crops` as the 43rd. Use the file list of each
suite for this revision, including every shard and any verified cached report.
Compare the `Selected test inputs` and `Selected browser inputs` records in
gates with the separate Turbo, Vitest and Playwright results. A missing
consumer is an error even when both the plan and the report omit it.

### Measured starting point

The [global toolchain run](https://github.com/EggProject/easter-review-desk/actions/runs/52889360399/attempts/1)
compared `10d79f48f4cdb314192a7259318def7e0b5d2ea4` with
`bdd34c64896ecf7aa139a187626c68db259a6b6f`. It ran 3,580 Vitest cases
in 346 distinct files and 1,231 Chrome cases in 140 files. The 93 repeated
database files bring the Vitest file count to 439 runs. The 30 assigned
jobs used 4,556 runner seconds, or 75.93 runner minutes. Plan used 25 seconds,
gates 223, verification 986, browsers 3,320 and CI complete 2. Sum the
duration of each assigned job in the [attempt](https://api.github.com/repos/EggProject/easter-review-desk/actions/runs/52889360399/attempts/1/jobs?per_page=100)
before rounding. The elapsed time was 699 seconds.

This full run provides a control for the shared toolchain only. For each
split, record both commits and the matching Actions run and attempt, selected
files, executed tests, restored outputs, skipped tasks and runner minutes
in the issue. Compare equivalent edits with the same cache conditions.
Leave savings unreported when a matching measurement is unavailable.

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
| Triggers | `workflow_dispatch` only | `push` on main and `pull_request` | `pull_request`, pushes to `main` and `workflow_dispatch` |

## Faults found in the references and not repeated

Harness reference:

- The comparison falls back to `HEAD~1`, which can omit affected inputs from earlier commits.
- The lock check runs a second Bun install (`bun install --lockfile-only`) in the
  same job.
- `knip`, prettier and the CI scripts' own tests run on every change.
- The browser job installs dependencies a second time in the same workflow.
- A shallow checkout is not refused.

Artifacts reference:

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
