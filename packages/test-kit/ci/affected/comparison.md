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
  `.github/scripts/affected/` and `.github/scripts/check/`.

## Pairing

| Part | Harness reference | Artifacts reference | This implementation |
| --- | --- | --- | --- |
| Checkout history | `fetch-depth: 0` | `fetch-depth: 0` and `filter: blob:none` | `fetch-depth: 0` and `filter: blob:none` (`ci.yml`) |
| Comparison range | Base from `git merge-base origin/main HEAD`, then `HEAD~1` | Implicit branch range of `--affected` | Explicit `github.event.pull_request.base.sha` and `head.sha`, passed as `TURBO_SCM_BASE` and `TURBO_SCM_HEAD` |
| Shallow history | Assumed complete | Assumed complete | Refused with a non zero exit before the selection (`git-range.ts`) |
| Selection | `turbo run lint typecheck test build --affected` | `turbo run typecheck lint format test build --affected` | `turbo run <task> --affected` for `build`, `test`, `typecheck` and `lint` one after the other, after a printed dry run: run together on the CI runner they pushed a server test past its timeout |
| Task level inputs | Not configured | `futureFlags.affectedUsingTaskInputs: true` with task `inputs` | `futureFlags.affectedUsingTaskInputs: true`; `typecheck`, `lint` and the server test declare the root files they read |
| Dependency install | Once per job, plus `bun install --lockfile-only` for the lock check | Once, unconditionally | Once, and only when the plan says some work can be selected |
| Root checks | Unconditional `knip`, prettier and the CI scripts' tests | Unconditional `bun run typecheck:root && bun test test/lint test/hooks` | Targeted checks derived from the changed paths (`root-checks.ts`, `check/run.ts`) |
| Lock drift | `bun install --lockfile-only && git diff --exit-code -- bun.lock` | None | The single `bun install --frozen-lockfile` fails with a lockfile diagnostic; the offline proof is in `lock.test.ts` |
| Triggers | `workflow_dispatch` only | `push` on main and `pull_request` | `pull_request` and `workflow_dispatch`, as the owner decided for this repository |

## Faults found in the references and not repeated

Harness reference:

- The base is taken from `git merge-base origin/main HEAD` rather than the pull
  request's base commit, and it falls back to `HEAD~1`, so the compared range can
  differ from the pull request.
- The lock check runs a second Bun install (`bun install --lockfile-only`) in the
  same job.
- `knip`, prettier and the CI scripts' own tests run on every change.
- The browser job installs dependencies a second time in the same workflow.
- A shallow checkout is not refused.

Artifacts reference:

- It triggers on a push to main, which this repository does not do.
- It installs dependencies unconditionally.
- It runs `--affected` without an explicit base and head, so the comparison
  depends on branch inference.
- It runs the blanket `bun run typecheck:root && bun test test/lint test/hooks`
  step on every pull request.
- It downloads the secret scanner from the network on every run.

## Cases and the tests that prove them

History:

- Shallow history and a missing base stop with a non zero exit before the
  selection: `select.test.ts`, "stops before selecting on a shallow history" and
  "stops before selecting when the base commit is missing".
- A detached head gives the same task list: `select.test.ts`, "gives the same task
  list on a detached head".
- A range of several commits is compared as a whole: `select.test.ts`, "covers the
  whole change range across several commits".

Root checks:

- A CI workflow or script change selects the selection test itself:
  `select.test.ts`, "selects the root check and no package task for a ci workflow
  change".
- A root script change selects the root typecheck and lint, and a quality script
  also selects the quality probe: `select.test.ts`, "selects the root checks and no
  package task for a root script change" and "selects the quality probe for a
  quality script change".
- The path mapping itself: `root-checks.test.ts`, "maps changed root files to the
  checks that read them".

Selection:

- An MCP change: `select.test.ts`, "selects only the mcp tasks and their
  prerequisites for an mcp change".
- A contract change: `select.test.ts`, "selects the contract tasks and its
  declared consumers for a contract change".
- A test input outside the package: `select.test.ts`, "selects the test that reads
  a changed test input".
- A global toolchain file: `select.test.ts`, "selects the package gates that read
  a changed global toolchain file".
- An evidence-only change: `select.test.ts`, "selects nothing for an evidence-only
  change and needs no dependency install".

Lock:

- A stale manifest and lockfile pair fails frozen install and differs after
  regeneration: `lock.test.ts`, "turns a stale manifest and lockfile pair into a
  difference after regeneration".
- A clean checkout installs frozen, builds the affected task, leaves tracked files
  unchanged and reports the Turbo cache on the repeated run: `lock.test.ts`,
  "installs frozen on a clean checkout, builds the affected task and reuses the
  cache".
