---
name: ci-workflows
description: "Rules for GitHub Actions CI. Use before writing or changing a file under .github/workflows/, an artifact upload step, or anything that affects coverage measurement: a coverage gate, a source exclusion, a no-cover pragma, coverage tooling."
---

# CI workflows

## Mikor használd

- Fájlt írsz vagy változtatsz a `.github/workflows/` alatt.
- Egy `actions/upload-artifact` lépést írsz vagy változtatsz.
- Olyasmit változtatsz, ami a lefedettségmérést érinti: coverage kaput, forrás-kizárást, no-cover pragmát, a coverage eszközt.

## Eljárás

### CI setup

- GitHub Actions runs CI for every ready PR in this public repository and for every push to `main`. While a pull request is a draft, run the affected tests locally after every repair. A build machine that holds the writer token of the remote Turbo cache runs the affected build, lint, type check, tests, root checks and browser suites before and during the review, and uploads their results. Keep other local checks strictly limited to necessary, focused diagnostics. Only the checks of the hosted run count for merge, also when they take such a result over. Keep draft jobs off runners.

  ```yaml
  on:
    pull_request:
      types: [opened, synchronize, reopened, ready_for_review]
    push:
      branches: [main]
    workflow_dispatch:
      inputs:
        base:
          required: true
          type: string

  concurrency:
    group: ${{ github.event.pull_request.draft && format('ci-draft-{0}', github.run_id) || (github.event_name == 'push' && format('ci-main-{0}', github.run_id)) || (github.event_name == 'workflow_dispatch' && format('ci-manual-{0}', github.run_id)) || format('ci-{0}', github.event.pull_request.number) }}
    cancel-in-progress: true

  jobs:
    some-job:
      if: github.event_name != 'pull_request' || !github.event.pull_request.draft
  ```

  1. **Draft → no runner.** Every job carries the `if:`. A skipped job starts no runner, so a draft costs no CI minutes however often it is pushed. Keep the draft condition even on the aggregate job that uses `always()` with `needs`.
  2. **`ready_for_review` starts the run.** `pull_request` does not fire on it by default, so it is listed in `types`. After that every push to the ready pull request runs CI, so the final head is always verified.
  3. **A newer push cancels the older run** of the same pull request (`ci-<number>` group, `cancel-in-progress: true`).
  4. The workflow also runs on every push to `main` and compares the pushed head with `github.event.before`. Give each of these runs its own `ci-main-<run_id>` group, so a newer merge does not cancel it. A manual `workflow_dispatch` requires the workflow on the default branch and a base SHA from main history. Give it a separate `ci-manual-<run_id>` group. Only the run of a push to `main` saves the task results for later runs, and its save job checks out `github.sha`. A pull request run only reads them, because a cache that it saves can only be restored by its own reruns. A manual run only reads them too: every pull request restores the cache of `main`, so only a commit that `main` already holds may fill it. Every other job checks out `github.event.pull_request.head.sha || github.sha`, the commit of its own event, and never a revision that another job passes on. A saved cache never changes, so its key ends with the run id and the restore step looks up the newest one by the key without the id. The save step only warns when it fails, so a lookup of the saved key follows it.
  5. **A draft's skipped run gets a group of its own** (`ci-draft-<run_id>`). A push and "Ready for review" can race: the push's run may still see `draft: true`, and in a shared group it would cancel the ready run, leaving the head unverified. With its own group a draft run can cancel nothing.
  6. Use `plan` to select work on the exact PR head, even for documentation. Use `gates` to validate the plan and prepare the shared build. A manual run cannot authorize a merge.
  7. Require all 36 check names directly on `main`. These include `pull request title`, `plan`, `gates`, `CI complete`, `verify (1)` through `verify (12)`, `browser (1)` through `browser (16)`, `codeql-actions`, `codeql-javascript-typescript`, `codeql-python` and `bun-audit`. Match the job counts to `planner.maxHostedVerificationGroups` and `planner.maxHostedBrowserGroups`. Use a job-level `if` to skip each unassigned number before runner allocation. Evaluate `CI complete` even after dependency failures. Both `CI complete` and `merge-pr.ts` must verify every numbered result against the affected plan. Require `success` for selected jobs and `skipped` for all others. Reject missing or mismatched results.

  Sources:
  - [Required check names](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/troubleshooting-rules#troubleshooting-required-status-checks)
  - [Required status checks and skipped jobs](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
  - `https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#pull_request` (activity types, `ready_for_review`, paths filters)
  - `https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs` (groups, `cancel-in-progress`)
  - `https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/changing-the-stage-of-a-pull-request` (draft pull requests cannot be merged)
  - `https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch` (a manual run on a chosen branch or tag; the workflow file on the default branch)
  - `https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching` (cache scope, keys and `restore-keys`)
- **CI jobs run only on a free Linux runner, never on macOS**: every job in `.github/workflows/`, the release workflow's included, runs on a Linux runner, with no macOS leg and no step or `if:` written only for macOS. Every workflow job sets `timeout-minutes`. Behaviour only macOS shows is tested in a Linux container instead. This binds CI only: the code stays portable and runs on a developer's Mac.
- **Every `actions/upload-artifact` step sets `overwrite: true`, under a name no other job of the same run uses, never one containing `github.run_attempt`.** Without `overwrite` "the action will fail if an artifact for the given name already exists" (`https://github.com/actions/upload-artifact`); with it "an artifact with a matching name will be deleted before a new one is uploaded". `overwrite` covers one job only: it "simply is a helper to delete the artifact before creating a new one" and "was not for parallel jobs" (`https://github.com/actions/upload-artifact/issues/506`), so parallel jobs uploading under one name race. Each job therefore uploads under a name of its own, a matrix job's carrying its matrix values, and `actions/upload-artifact/merge` joins them. `run_attempt` stays out because "Re-run failed jobs" reruns only the failed jobs: the passing jobs' artifacts keep their first attempt's names, so no single attempt's name would find every artifact.

### Coverage gates

- **In a repository with coverage gates, the gates keep the full executable runtime denominator.** Every runtime program is measured in its own metric against its minimums, and every runtime source file is included, files no test executes too. The code an install runs is gated at 80% per metric, so work can move faster; measured repository infrastructure, such as CI guard scripts, keeps an exact 100% gate. Actual 100% completeness is reported apart from passing those limits, and the reports retain all missing outcomes. No manual source exclusions or no-cover/no-branch pragmas hide missing behavior. Denominators come from the source, count every boolean operand on a line and every case and loop outcome, and the tool fails on control flow it cannot measure. Structurally impossible outcomes need explicit automatic proof and remain visible in reports. Instrumentation uses caller-side copies and local fixtures only; it never writes into a real system, and the instrumented program's outputs and exit codes are compared with the original's. Missing measurement, skipped CI tests or coverage below the limits fails CI, whose artifacts survive failures. Workflow commands, manifests, docs, tests and coverage tooling are infrastructure outside the runtime metric. Code the coverage tool cannot measure, such as SQL, is checked by test cases against a recorded schema, not a numeric coverage claim. A product report is never called whole-repository coverage.

## Buktatók

- **Egy közös concurrency-csoport egy draftnak és a kész PR-nak:** a draft push futása még `draft: true`-t lát, és a közös csoportban törölné a `ready_for_review` futását, így a fej ellenőrizetlen maradna. Ezért a draft futás saját `ci-draft-<run_id>` csoportot kap.
- **`github.run_attempt` az artifact nevében:** a "Re-run failed jobs" csak a bukott jobokat futtatja újra, a sikeres jobok artifactjai az első kísérlet nevén maradnak, ezért egyetlen kísérlet neve sem találná meg mindet.
- **`overwrite: true` párhuzamos jobokon:** csak egy jobon belül véd, a közös néven feltöltő párhuzamos jobok versenyeznek. Minden job saját néven tölt fel.
- Ha útvonalszűrő miatt elmarad a kötelező workflow, az ellenőrzés függőben marad. Az érintettséget a `plan` dönti el.
- **A checkout `ref` from the output of another job:** CodeQL reports cache poisoning with the severity high when a workflow with a `workflow_dispatch` or `schedule` trigger checks out `needs.<job>.outputs.<name>` and then runs code of that checkout or saves a cache, and a ruleset that requires code scanning then blocks the merge. Neither the scanner nor a reader can tell that such an output names the commit of the event. Check out the commit from the event itself, `github.event.pull_request.head.sha || github.sha`, and let only the run of a push to the default branch save a cache.
- **Szemmel ellenőrzött workflow:** egy hiányzó `timeout-minutes` vagy draft-`if:` szemmel könnyen kimarad, és csak akkor derül ki, amikor egy job órákig fut, vagy egy draft is CI-percet visz. Ezért a gépileg eldönthető pontokat a `ci-lint` ellenőrzi, nem az olvasás.

## Ellenőrzés

- `node scripts/ci-lint.mjs <repo>/.github/workflows` ennek a skillnek a mappájából ([scripts/ci-lint.mjs](scripts/ci-lint.mjs)) 0-val lép ki. A script a fenti szabályokat ellenőrzi:
  - a pull requestre induló workflow minden jobjának `if:` feltétele kihagyja a draftot,
  - minden job `timeout-minutes`-ot állít, és nincs macOS-es job,
  - minden `actions/upload-artifact` lépés `overwrite: true`-t állít, saját néven tölt fel, és a név nem tartalmaz `github.run_attempt`-et.

  A YAML-t a rögzített npm-es `yaml@2.9.1` csomag olvassa `npx`-szel, `--strict` kapcsolóval, mert anélkül a hibás fájlra is 0-val lép ki. Ha az `npx` nem tud futni, a script 2-es kóddal megáll, és megnevezi.
- A `ci-lint` változtatása után a tesztje zöld: `node --test scripts/test/` a skill mappájából ([scripts/test/ci-lint.test.mjs](scripts/test/ci-lint.test.mjs)). A teszt nem hívja a valódi `npx`-et: egy hamis `npx` ([scripts/test/support/fake-npx.mjs](scripts/test/support/fake-npx.mjs)) a `yaml@2.9.1`-ből rögzített válaszokat adja vissza. Új vagy megváltozott YAML-bemenetnél a teszt megbukik, és a hiányzó választ a `CI_LINT_RECORD=1 node --test scripts/test/` paranccsal kell rögzíteni, a változást pedig átnézni.
- A coverage kapuk a teljes futtatható runtime nevezőt tartják, nincs kézi forrás-kizárás és no-cover pragma, és a hiányzó mérés, a kihagyott CI-teszt vagy a limit alatti lefedettség megbuktatja a CI-t.
