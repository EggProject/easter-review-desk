# AGENTS.md

Review Desk is a review workspace for screenshots, HTML pages, text and video, with marks, decisions and submissions. It is a Turborepo monorepo built with Bun, and it is built by several coding agents, one GitHub issue at a time.

## Packages

| Package | Root |
| --- | --- |
| `@easter-review-desk/web` | `apps/web` |
| `@easter-review-desk/server` | `apps/server` |
| `@easter-review-desk/deploy` | `apps/deploy` |
| `@easter-review-desk/extension` | `apps/extension` |
| `@easter-review-desk/contract` | `packages/contract` |
| `@easter-review-desk/mark-engine` | `packages/mark-engine` |
| `@easter-review-desk/test-kit` | `packages/test-kit` |
| `@easter-review-desk/theme` | `packages/theme` |

The source packages `contract`, `mark-engine`, `test-kit` and `theme` are imported as `@easter-review-desk/<package>/<path under src>`.

`docs/prototype` and the root of `docs/extension` are npm reference packages, not workspaces.

## Install and the gates that exist today

- Outside Docker every command of the project runs through [mise](https://mise.jdx.dev/): `mise exec -- <command>`, or a shell with `mise activate`. The root `mise.toml` pins Node 26.13.1 and Bun 1.4.5. A new checkout or worktree runs `mise trust` and `mise install` first. A document may show a host command without the `mise exec --` prefix; it still runs through mise. Inside a Docker container mise is not used, and the container's own Bun and Node run.
- `bun install --frozen-lockfile` installs every workspace from the root lockfile.
- `bun run build` runs the `build` script of every package through Turborepo. A package's script is a placeholder until the issue that builds that package replaces it.
- `bun run test` runs the tests of every package through Turborepo in parallel.
- `bun run test:sessions` runs the session tests through Turborepo.
- A package's focused test script runs from the package folder, for example `cd apps/server && bun run test:storage`. The script names are in the package's `package.json`.
- `bun run browser <feature>` runs, from the root, the Playwright suite in `packages/test-kit/browser/<feature>/` in a real Chrome browser. The runner and each suite are added by the issue that owns them.
- The local CI controller checks the candidate's reviewed `_github/workflows/ci.yml` and plans affected work with `_github/scripts/affected/select.ts`. Affected checks use the merge base of fetched `origin/main` and the candidate head. Commit validation uses the PR target. The controller runs `bun install --frozen-lockfile` when the plan requires it, checks commit messages, selects affected task IDs and exact test files, runs their explicit closure with `turbo run --only` for `build`, `test`, `typecheck` and `lint`, and verifies actual execution against Turbo summaries. Package gates run alongside browser jobs after build verification. Package tests run concurrently. Server and test-kit each use two Vitest workers on the measured 24-way host, configured by `vitestWorkers` in `packages/test-kit/config/shared.json`. Within one run, isolated jobs reuse verified checkout, frozen install, build outputs and a platform-checked Docker image. When the candidate provides the browser prebuild script, the controller prepares the selected suites once and verifies the copied outputs in each job. Up to four browser groups run concurrently. As slots open, the theme screenshot suite runs fully parallel in one Playwright job on a separate Docker display. The controller checks Playwright JSON results against the matrix and verifies headed smoke separately. It runs affected root checks with `_github/scripts/check/run.ts` (the typecheck, lint and quality test of the root `scripts`, the CI planner tests, and the prototype's own gates) and executes the browser groups selected by the Turborepo affected task graph. A changed root file that a task lists among its `turbo.json` inputs as `$TURBO_ROOT$/...`, selects that task subject to the test dependency graph. The controller inspects release-please version PRs without running CI or publishing a status.

### Controller configuration

The trusted checkout reads `controller` in `_github/scripts/config.json` before
installation. Retry delays are positive integer milliseconds. Merge retries
may be zero, history depth must be positive and browser slots range from one
through four. Lock, SQLite guard and approval paths must be distinct beneath
the state directory. The decoder pins command options that enforce the merge
and release contract. Node follows the reviewed workflow and release-please
follows the exact test-kit dependency. The isolated merge scenarios run in
separate Vitest files within the existing worker limit.

Set `controller.browserWorkers` for the machine running the controller. The
`host` allowance is 18 on the measured 24-way host after allowing for six
native Vitest workers. The `docker` allowance is 10 on the ten-CPU VM.
Both must cover the slot counts and the `perJob` limit of five. All three are
positive safe integers. Each run divides the smaller allowance by the number
of concurrent jobs, rounding down. Four groups start with two workers each.
The last launch can use remaining capacity up to the per-job limit, including
capacity released by completed jobs. Headed smoke runs separately. The
controller verifies the requested worker count in each Playwright report.

### CI planning and root checks

Run `bun _github/scripts/affected/select.ts [--plan|--selection] <base> <head>` from the checkout.
The plan reports installation and checks before dependencies exist. Without flags it lists tasks followed by the same ordered checks as the plan. With `--selection` it
reports a selection record with revisions, files, owners and changed inputs, followed by Turbo tasks and final checks.
The planner resolves modules with Vite under a physical temporary root for each Git tree.
The extension and test-kit use the disjoint directory lists in `planner.discovery`.
The `optIn` list names manual runs that require an explicit request outside CI.
Its `affected` directory belongs to test-kit and has a separate CI owner.
List a reviewed path without consumers in `planner.noTestInputs` by exact name.
Unclassified changes fail planning. Check Turbo browser inputs before exempting documentation.
Declare additional runtime inputs in `_github/scripts/test-inputs.json`, keyed by consumer path or glob.
The controller checks each Vitest JSON report against its owner’s files.
Only `ci-affected` runs the selected planner files. Other test-kit files run in the package task. Run `bun _github/scripts/affected/browser-plan.ts <base> <head>`
for the browser matrix and `bun _github/scripts/check/run.ts <check> [check...]` for named checks.

Edit [the CI settings](_github/scripts/config.json) beside the decoder. All keys are
required. Unknown keys fail. Lists must be nonempty. Paths are relative, with no empty,
dot or parent segments. Use letters, digits, underscores, dots and hyphens in
each segment. Paths cannot start with a hyphen. A file cannot also serve as a
directory or contain another configured path. Commands and check names start with a lowercase letter and use
lowercase letters, digits and hyphens. Script names also permit colons. Argument lists
contain separate tokens made of letters, digits, underscores, dots, colons or hyphens.
The first token of `compiler` and each `prototypeSteps` entry must be a command
name. An npm `run` step requires a script name. The trusted controller validates
check names using its own checkout's settings. Keep secrets out of this file.

- In `planner`, `maxBrowserGroups` counts groups, `themeScreenShards` counts isolated theme jobs and `maxBufferBytes` limits dry-run
  output in bytes. All three are positive safe integers. Coordinate changes to the group
  limit and check names with the trusted controller.
- `planFlag` is the trusted controller’s fixed `--plan` option. `manifest` supplies the workspace list,
  `graph` supplies Turbo tasks, and changes to either, `lockfile` or any
  `additionalGlobals` entry trigger installation. These paths must be distinct.
- A nonempty environment override named by `turboOverride` wins over `localTurbo`,
  then the top-level `bunx` command runs `turboPackage`. The two required revisions
  override inherited `baseVariable` and `headVariable` values during affected runs.
  These names must match the existing TURBO_BIN, TURBO_SCM_BASE and TURBO_SCM_HEAD
  interfaces. The `telemetry` keys `TURBO_TELEMETRY_DISABLED` and `DO_NOT_TRACK`
  override inherited values with the strings `0` or `1`.
- `affectedFlag` selects changed tasks and `onlyFlag` restricts browser selection
  to direct matches. They must be Turbo's affected and only options. `cloneFlags`
  accepts Git's shared-object and deferred-checkout options once each. Checkout
  always detaches HEAD.
- `checks` gives distinct CLI names for `typecheck`, `lint`, `quality`, `affected`
  and `prototype`, in execution order. In `root`, `scripts` selects typecheck and
  lint. Its `qualityDir` subtree, the manifest and the distinct `qualityFiles`
  select quality. The distinct `ciDirs`, graph and `warningPolicy` under `scripts`
  select affected tests. The `prototype` subtree selects its own checks.
- `bunx` runs `root.compiler` with `project` under the quality directory and
  `root.linter` on the scripts tree with ESLint's `excludeFlag` for the quality
  directory's `fixtures` subtree. `root.bun` runs `qualityScript` at the repository
  root and `affectedScript` in `testKit`. `root.npm` runs the ordered argument
  lists in `prototypeSteps` from `prototype`.

## Review Desk MCP

Every agent must use the project's `review-desk` MCP server during development.
Read `skill://review-desk/SKILL.md`, call `session_open` once per session and
reuse the session ID when resuming. Before asking the owner, check
`decisions_search` for an existing decision.

Send work that needs the owner's review through `review_send`. Include the
revision and the actual material to review. Share the returned URL with the
owner and call `review_follow`. Submit corrections as a new round of the same
review. Verify the decision with `review_get` and record its ID in the issue.
Keep the GitHub evidence and independent code review required below.

## Work rules

- **Cleanup is mandatory for every agent and script.** Track the exact paths and resource IDs created by each task, including delegated work. Release them as soon as the last consumer finishes, on success, failure and interruption. This applies to merge and CI runs, local builds, tests and manual checks. Before handing off or closing a task, use the [clean skill](.agents/skills/clean/SKILL.md) to verify that temporary files, duplicate evidence, disposable worktrees, merged task branches, temporary Docker images, containers, networks, volumes, builders and their build caches are gone. Keep required evidence, deliverables, data and unfinished changes. Record any remaining owned resource and the reason it could not be removed.
- **Git is the only backup for project work.** Never create or leave a separate local backup unless the owner explicitly requests one. This includes archives, patches, Git bundles, recovery packs and copies under `.git`, temporary directories or any other location. Never archive disposable files before deleting them. Keep required evidence only in its designated location. Delete each owned scratch file, duplicate and temporary directory as soon as its last consumer finishes, then verify removal. If a worktree contains uncommitted changes that must be preserved, leave them in place and report them. Never create a backup or a commit solely to remove that worktree.
- Limit cleanup to resources proven to belong exclusively to the task. Use exact paths and identifiers. Never inspect other terminals or sessions, stop unrelated processes, run a machine-wide prune or clear a shared builder cache. Isolate temporary builds so their cache can be discarded safely. Verify cleanup against the task's own records. Report cleanup failures alongside the original result.

- After independent review, `merge-pr.ts` runs the single local CI gate. When `ci-browser-smoke` is selected, retain the complete passing `bun run browser ci-browser-smoke` output with the headed MV3 result and exact input revisions in the PR. The headed MV3 capture test runs locally because Chromium reported `Failed to capture tab: image readback failed` in CI and 275 CI capture probes did not reproduce it, leaving the cause unmeasured. The local controller runs the cart tests when selected.
- Every development, fix and change is backed by a web search before it is built: the official documentation of the tools involved and the established solution, cited with its sources in the issue or the pull request. For every error, the first step is a web search for the exact error text and the tool name. A solution of our own is written only when the search found none, and the report says so.
- A leaf issue is one unit of work: one agent, one branch and one pull request, verifiable on its own.
- Larger work is split into smaller issues that can each be done and verified on their own, with parent and child links set on the GitHub issues.
- Every issue has real, detailed, task-specific acceptance criteria that are objectively checkable and state the behaviour and the result to prove.
- Every function that can be checked in a browser has a real-browser test among the issue's mandatory acceptance criteria.
- Where it makes sense, an issue carries detailed diagrams, pictures, screenshots, flowcharts or architecture diagrams.
- Issues and their acceptance criteria follow the plan pages, the owner's decisions recorded in the issue and the developed application strictly.
- The full, safe dependency graph of execution is defined, with direct and indirect dependencies, and each dependency is an edge between the GitHub issues themselves.
- The graph has no cycle and lets independent issues run in parallel safely.
- An issue starts only when every issue it is blocked by is closed. Independent issues run in parallel, and dependent issues run in the order of the graph.
- No implementation starts on an issue before its structure, its acceptance criteria, its coverage of the plan and its place in the dependency graph are verified.
- Parallel work must not produce changes that conflict with each other. Each issue writes only the files its own text names, and two issues that run in parallel never write the same file.
- An issue changes a manifest, `turbo.json`, a `tsconfig` or the lint configuration only when its own text lists that file among the files it may write.
- Commits follow Conventional Commits.
- Every pull request goes through `bun _github/scripts/commits/merge-pr.ts <pr-number>` from trusted main. For ordinary PRs the command runs mandatory local CI for the exact PR head, retains the report and log, and publishes the `local-ci` status before requesting a SHA-matched squash merge with the exact PR title as the commit subject. Record the tested revisions, run ID, evidence location and resulting main SHA in the issue. Keep merge and status credentials in the trusted controller and out of validation subprocesses. GitHub Free cannot enforce this path for the private repository. Ordinary PRs require independent review. After an ordinary merge the controller runs local release-please and automatically inspects and squashes at most one eligible version PR against freshly landed main under the same lock. Direct version merges use the same inspection and squash message check. The independently reviewed machine inspection replaces manual review only for generated version PRs. Record the inspection evidence, squash SHAs and the verified tag and release. If release fails, reconcile its effects and run `bun _github/scripts/commits/local-ci-release.ts` from trusted main. Other merge routes and direct pushes to main are prohibited. Follow [the merge procedure](_github/merge.md).

## Code rules

- Use full, precise names without abbreviations for commands, tasks, files, functions, types and variables. Name each command for the action it performs and its target.
- [Type assertions](https://typescript-eslint.io/rules/consistent-type-assertions/) (`value as T` and
  `<T>value`) are forbidden. Keep `as const` for literals. Use a typed declaration,
  [satisfies](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html#the-satisfies-operator)
  or a [type guard](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#using-type-predicates).
  Export and share guards within each package. Call each guard in unit tests that expect true for
  every accepted shape and false for each violated condition, including null, undefined, primitives,
  missing fields and incorrect field types where applicable.
- TypeScript is strict and the lint rules are strict.
- One TypeScript file has exactly one well defined responsibility.
- The inner structure of each package is logical and maintainable. Code is grouped by responsibility, and not everything goes into one folder.
- YAGNI, and the shortest solution that works. Every new piece of code is justified by the behaviour it delivers, and needless code is cut back to what the behaviour needs.
- Every package has its own `AGENTS.md` that describes its purpose, responsibility, content, structure and development rules.
- Agents follow this file, `REVIEW.md` and the `AGENTS.md` and `REVIEW.md` of every package they touch. A package's own documents are binding where they exist.

## Test rules

- Run Effect tests with [@effect/vitest](https://github.com/Effect-TS/effect/blob/main/packages/vitest/README.md)
  and the pinned Effect guide. Use `it.effect`, scoped resources and shared layers where needed.
  Advance simulated time with [TestClock](https://effect.website/docs/v4/testing/testclock).
  Use `it.live` for integration tests that require live runtime services. Never run a nested runtime in a test.
- Supply Effect services through [Context and Layer](https://effect.website/docs/v4/requirements-management/layers).
  Replace the service with a test layer instead of mocking its module or overriding globals.
- For browser, Node and third-party APIs use the library's test support or
  [Vitest mocks](https://vitest.dev/api/vi). Restore spies and unstub globals after every test,
  including on failure. Isolate module mocks and undo dynamic replacements.
- Keep [Effect runners](https://effect.website/docs/v4/getting-started/running-effects) and
  [ManagedRuntime](https://effect.website/docs/v4/runtime) at process, framework and external
  callback boundaries. Compose effects inside those boundaries.
- The coverage percentage is not the main measure. The objective proof of real behaviour is.
- Smoke tests, golden tests and input and output based checks and measurements carry the weight.
- Tests meet the quality bar for software built with LLM agents in 2026: deterministic, isolated from each other, and checking behaviour rather than implementation detail.
- Every function that can be checked in a browser is tested in a real Chrome browser.
- Where it makes sense, screenshots prove the visual and functional result.
- Checks cover invalid input, boundary values and error handling flows.
- The agent that implements a function verifies it for real before it opens the pull request.
- A failed check is fixed, and the affected checks run again.
- Test results and the evidence of the checks are recorded in the GitHub issue they belong to.

## Evidence rules

- The state of each issue always shows the real state of the work. The work done, the test results and the fulfilment of each acceptance criterion are written into the issue.
- Where it makes sense, screenshots in the issue prove the work.
- Screenshots of an issue are committed in its pull request under `docs/evidence/issue-<number>/`, where the number is the GitHub issue number.
- The issue links a screenshot with a URL pinned to the exact commit that contains it, never to a branch.

## Plan and reference

- The plan pages in `docs/artifact/site-src/pages` decide what the product does.
- The developed application is the visual and functional reference. A change to its look or its behaviour is decided by the owner and recorded in its issue, and the application's approved screenshots prove it.
- The prototype in `docs/prototype` and `docs/extension` is an earlier reference. It no longer decides the look or the behaviour.
- No solution is invented that differs from the accepted plan, the owner's decisions recorded in the issue or the developed application.

## Failed gate

- A gate that fails is fixed at its cause. The affected checks are run again, and their output is recorded in the issue.
- An issue is closed only after the fixed checks pass and the recorded output shows it.
- Acceptance criteria are never weakened or changed to make a faulty or partial implementation pass.

## Binding documents

- This file and `REVIEW.md` at the repository root are the rules and expectations of the project.
- `REVIEW.md` tells a reviewer what to check in a pull request and when an issue may be closed.
- A rule lives in one of the two files, and the other links to it.

## React skills

> **Warning:** using the React skills installed from `vercel-labs/agent-skills` under `.agents/skills/` (linked under `.claude/skills/`) is mandatory. Every agent uses them whenever its work touches React code or the user interface: the main session, every subagent and every Codex run.

## shadcn

The user interface of this repository is built with shadcn/ui. The project skill for shadcn lives at `.agents/skills/shadcn/SKILL.md`. An agent whose work touches a user interface (writing, changing or reviewing a screen, a component, a page or its styles in `apps/web`, `apps/extension`, `docs/extension` or a browser suite page) reads it completely first, and follows its rules.

## Shared UI components

The web app and the Chrome extension use one component library. Both applications
import each shared component from the same source file. Never copy a web component
into the extension or maintain a separate extension UI kit. Reuse the same buttons,
form fields, cards, dialogs, alerts, icons and other controls on the options page
and in the side panel. Keep Chrome APIs and screen composition in the extension.

Make common fixes and variants in the shared component. Verify them in both
applications, in light and dark mode for both themes. Feedback on a shared element
in one theme applies to both themes unless the owner explicitly limits its scope.

## Effect

This repository uses the Effect TypeScript library. The project skill for Effect lives at `.agents/skills/effect-ts/SKILL.md`, and an agent opens it first when its work touches Effect.

Before any Effect code is written or reviewed, read `node_modules/effect/AGENTS.md` completely, and follow the links in it where it says to. The guide ships with the pinned Effect release, so it describes the exact API of this checkout.

When the guide does not answer a question about an API or a concept, read the source under `node_modules/effect/src`.

## Munkaszabály

- **Ha valami nem megy / hibát ad / nem úgy működik, ahogy várnánk: kötelező utánanézni a weben** (keresés + hivatalos dokumentáció, GitHub issue, fórum), mielőtt találgatnánk vagy tovább próbálkoznánk. A találgatás helyett dokumentált megoldás kell. Ezt a szabályt minden al-ágensnek is át kell adni a feladatkiírásban.

## Review Desk merge token

- A `merge-pr.ts` és a `local-ci.ts` által kért `REVIEW_DESK_CI_STATUS_TOKEN` a `gh` saját tokenje: `REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)" bun _github/scripts/commits/merge-pr.ts <pr>`. A `gh` fiók `repo` scope-ja fedi a commit statust. Ezt soha nem kérdezem meg a felhasználótól, és a tokent soha nem írom ki.

## Nincs szabályszegés

- A felhasználó parancsát pontosan úgy hajtom végre, ahogy kimondta. Nem írom felül, nem cserélem le mással, nem bővítem és nem szűkítem.
- A leírt szabályokat mindig betartom: ezt a fájlt, a munkaterület `AGENTS.md`-jét és a repository szabályait. Advisor, subagent vagy saját mérlegelés nem ad felmentést alóluk.
- Ha egy parancs nem világos, vagy ütközik egy leírt szabállyal, megállok és megkérdezem a felhasználót, nem döntök helyette.

## A tulajdonos szabályai a munkára (2026-12-19)

- **A tulajdonos üzenete soha nem kerül szó szerint sehova.** Issue, komment, PR, commit üzenet, dokumentáció és brief a tulajdonos döntésének tartalmát semleges, saját megfogalmazásban rögzíti. Idézet, beillesztett üzenet, blockquote és a tulajdonos szavaira hivatkozó zárójel tilos.
- **Időzítő nem takarhat el hibát.** Időzítő a `setTimeout`, a `setInterval`, a sleep és az `Effect.sleep`, a `waitForTimeout`, a Schedule-alapú késleltetés, a polling-intervallum, a valós órára épülő határidő (`performance.now()`, `Date.now()`) és a megemelt timeout. Időzítő a kódban és a tesztben csak ott lehet, ahol forrással igazoltan indokolt: a terv vagy a prototípus magát az időzített viselkedést írja elő, vagy a #470 Javaslata „Marad” jelöléssel megtartja, vagy az eszköz hivatalos dokumentációja pont erre az esetre ajánlja, és két független közösségi forrás megerősíti. A döntés előtt webes keresés kötelező, és a forrás a PR-ba kerül. Minden más időzítő helyett arra az eseményre, jelzésre vagy kimenetre kell várni, amelyre a kód valójában vár, és ha a várakozás a termék hibáját takarja, a termék javul. A kiváltott időzítő nem kerül vissza.
- **Beállítható érték nincs a kódban.** Minden beállítható érték a kódon kívüli konfigurációban van, területenként egy helyen, ahol nem kell keresni. A test-kit konfigurációja a `packages/test-kit/config/` mappa: a közös értékek a `shared.json`-ban, a próbák saját értékei a `<suite>.json`-ban. A #470 Javaslatában „Marad” és „Nem törlődik” jelölésű tételek változatlanok maradnak.
- **A terhelés alatt bukó teszt hibás.** Ha egy teszt elbukik, mert mellette más munka fut, az hiba, és a gyökérokánál javul. A vizsgálat a termékkódra is kiterjed: ha a hiba a termékben van, például versenyhelyzet vagy hiányzó jelzés, a termék javul, a teszt soha nem gyengül. Párhuzamos Docker-futást vagy párhuzamos `merge-pr.ts`-futást semmilyen szabály nem korlátoz.
- **Minden teszt hamisítja a külső függőségeit.** Valódi klaszter, adatbázis-szerver, hálózati vagy külső szolgáltatás és modell helyett hamisítvány áll: stub parancs a `PATH`-on, fake kliens vagy a rögzített verzióból felvett válasz. A tesztfuttatók, a valódi Chrome, amelyet a böngészős tesztek előírnak, és a csak ideiglenes mappát érintő helyi eszközök nem függőségek.
- **Az e2e tesztek előre lefordított buildet kapnak.** A CI a webappot, az extensiont és a tesztek fixture-jeit egyszer fordítja le a futás elején, és a böngészős suite-ok ezt a buildet kapják egy HTTP szerverről kiszolgálva. Suite-onként nincs külön fordítás.
- **A javítás nem kerüli meg a szabályt.** Ha egy teszt és egy tulajdonosi szabály ütközni látszik, a kód a szabályt követi, és a teszt a szabálynak megfelelő viselkedést ellenőrzi. Konfigurálható érték nem kerül vissza a kódba, időzítő nem kerül vissza, és valódi függőség nem kapcsol be azért, hogy egy teszt zöld legyen. Ha ez nem oldható meg, az blokkoló, és a felhasználó dönt.
- **Billegő teszt nulláról íródik újra**, webes kereséssel. Előtte a gyökérokot mérés bizonyítja, és ha a hiba a termékben van, a termék javul.
- **Nincs külön issue a munka közben talált hibára.** A talált hiba annak az issue-nak a PR-jában javul, amelyiken a munka folyik, és az issue szövege rögzíti.
- **Nincs miniatűr PR.** Az egységeket külön ágensek, párhuzamosan és ütközés nélkül készítik, a kész, reviewzott munka biztonságosan összevonva kerül egy közös ágba, és arra fut a `merge-pr.ts`.
- **A reviewer javít.** A review minden megállapítását a reviewer maga javítja a gyökérokánál, és újrafuttatja az érintett kapukat.
- **Nincs mentegetőzés, és nincs megállás világos parancs mellett.** A válasz nem kezdődik beismeréssel vagy bocsánatkéréssel (például: „igazad van”), és nem magyarázza a korábbi viselkedést. Ha a parancs és a cél világos, a munka kérdezés és megállás nélkül halad a befejezésig. A válasz rövid: tények és a következő lépés.

## Köztes lépések

- A köztes lépéseket nem írom ki a felhasználónak.