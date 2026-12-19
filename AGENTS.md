# AGENTS.md

Review Desk is a review workspace for screenshots, HTML pages, text and video, with marks, decisions and submissions. It is a Turborepo monorepo built with Bun, and it is built by several coding agents, one GitHub issue at a time.

## Packages

| Package | Root |
| --- | --- |
| `@easter-review-desk-mcp/web` | `apps/web` |
| `@easter-review-desk-mcp/server` | `apps/server` |
| `@easter-review-desk-mcp/mcp` | `apps/mcp` |
| `@easter-review-desk-mcp/extension` | `apps/extension` |
| `@easter-review-desk-mcp/contract` | `packages/contract` |
| `@easter-review-desk-mcp/mark-engine` | `packages/mark-engine` |
| `@easter-review-desk-mcp/test-kit` | `packages/test-kit` |

The source packages `contract`, `mark-engine` and `test-kit` are imported as `@easter-review-desk-mcp/<package>/<path under src>`.

`docs/prototype` and the root of `docs/extension` are npm reference packages, not workspaces.

## Install and the gates that exist today

- `bun install --frozen-lockfile` installs every workspace from the root lockfile.
- `bun run build` runs the `build` script of every package through Turborepo. A package's script is a placeholder until the issue that builds that package replaces it.
- `bun run test` runs the tests of every package through Turborepo, one package at a time (issue 328).
- `bun run test:sessions` runs the session tests through Turborepo.
- A package's focused test script runs from the package folder, for example `cd apps/server && bun run test:storage`. The script names are in the package's `package.json`.
- `bun run browser <feature>` runs, from the root, the Playwright suite in `packages/test-kit/browser/<feature>/` in a real Chrome browser. The runner and each suite are added by the issue that owns them.
- The local CI controller checks the candidate's reviewed `_github/workflows/ci.yml` and plans affected work with `_github/scripts/affected/select.ts`. Affected checks use the merge base of fetched `origin/main` and the candidate head. Commit validation uses the PR target. The controller runs `bun install --frozen-lockfile` when the plan requires it, checks commit messages, selects affected task IDs, runs their explicit closure with `turbo run --only` for `build`, `test`, `typecheck` and `lint`, and verifies actual execution against Turbo summaries. Package tests use `--concurrency=1`. Within one run, isolated jobs reuse verified checkout, frozen install, build outputs and a platform-checked Docker image. Up to four balanced browser groups run two at a time. The controller checks Playwright JSON results against the matrix and verifies headed smoke separately. It runs affected root checks with `_github/scripts/check/run.ts` (the typecheck, lint and quality test of the root `scripts`, the CI planner tests, and the prototype's own gates) and executes the browser groups selected by the Turborepo affected task graph. A changed root file that a task lists among its `turbo.json` inputs as `$TURBO_ROOT$/...`, such as `release-please-config.json` or `bun.lock` for the `test-kit` tests, selects that task. The controller inspects release-please version PRs without running CI or publishing a status.

### CI planning and root checks

Run `bun _github/scripts/affected/select.ts [--plan] <base> <head>` from the checkout.
The plan reports installation and checks before dependencies exist. Without the flag it
reports Turbo tasks and checks. Run `bun _github/scripts/affected/browser-plan.ts <base> <head>`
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

- In `planner`, `maxBrowserGroups` counts groups and `maxBufferBytes` limits dry-run
  output in bytes. Both are positive safe integers. Coordinate changes to the group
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

## Work rules

- After independent review, `merge-pr.ts` runs the single local CI gate. When `ci-browser-smoke` is selected, retain the complete passing `bun run browser ci-browser-smoke` output with the headed MV3 result and exact input revisions in the PR. The headed MV3 capture test runs locally because Chromium reported `Failed to capture tab: image readback failed` in CI and 275 CI capture probes did not reproduce it, leaving the cause unmeasured. The local controller runs the cart tests when selected.
- Every development, fix and change is backed by a web search before it is built: the official documentation of the tools involved and the established solution, cited with its sources in the issue or the pull request. For every error, the first step is a web search for the exact error text and the tool name. A solution of our own is written only when the search found none, and the report says so.
- A leaf issue is one unit of work: one agent, one branch and one pull request, verifiable on its own.
- Larger work is split into smaller issues that can each be done and verified on their own, with parent and child links set on the GitHub issues.
- Every issue has real, detailed, task-specific acceptance criteria that are objectively checkable and state the behaviour and the result to prove.
- Every function that can be checked in a browser has a real-browser test among the issue's mandatory acceptance criteria.
- Where it makes sense, an issue carries detailed diagrams, pictures, screenshots, flowcharts or architecture diagrams.
- Issues and their acceptance criteria follow the plan pages and the prototype strictly.
- The full, safe dependency graph of execution is defined, with direct and indirect dependencies, and each dependency is an edge between the GitHub issues themselves.
- The graph has no cycle and lets independent issues run in parallel safely.
- An issue starts only when every issue it is blocked by is closed. Independent issues run in parallel, and dependent issues run in the order of the graph.
- No implementation starts on an issue before its structure, its acceptance criteria, its coverage of the plan and its place in the dependency graph are verified.
- Parallel work must not produce changes that conflict with each other. Each issue writes only the files its own text names, and two issues that run in parallel never write the same file.
- An issue changes a manifest, `turbo.json`, a `tsconfig` or the lint configuration only when its own text lists that file among the files it may write.
- Commits follow Conventional Commits.
- Every pull request goes through `bun _github/scripts/commits/merge-pr.ts <pr-number>` from trusted main. For ordinary PRs the command runs mandatory local CI for the exact PR head, retains the report and log, and publishes the `local-ci` status before requesting a SHA-matched squash merge with the exact PR title as the commit subject. Record the tested revisions, run ID, evidence location and resulting main SHA in the issue. Keep merge and status credentials in the trusted controller and out of validation subprocesses. GitHub Free cannot enforce this path for the private repository. Ordinary PRs require independent review. After an ordinary merge the controller runs local release-please and automatically inspects and squashes at most one eligible version PR against freshly landed main under the same lock. Direct version merges use the same inspection and squash message check. The independently reviewed machine inspection replaces manual review only for generated version PRs. Record the inspection evidence, squash SHAs and the verified tag and release. If release fails, reconcile its effects and run `bun _github/scripts/commits/local-ci-release.ts` from trusted main. Other merge routes and direct pushes to main are prohibited. Follow [the merge procedure](_github/merge.md).

## Code rules

- Strongly typed TypeScript with proper generics, interfaces and type guards.
- TypeScript is strict and the lint rules are strict.
- One TypeScript file has exactly one well defined responsibility.
- The inner structure of each package is logical and maintainable. Code is grouped by responsibility, and not everything goes into one folder.
- YAGNI, and the shortest solution that works. Every new piece of code is justified by the behaviour it delivers, and needless code is cut back to what the behaviour needs.
- Every package has its own `AGENTS.md` that describes its purpose, responsibility, content, structure and development rules.
- Agents follow this file, `REVIEW.md` and the `AGENTS.md` and `REVIEW.md` of every package they touch. A package's own documents are binding where they exist.

## Test rules

- Tests use what Effect offers for testing.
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

## Plan and prototype

- The plan pages in `docs/artifact/site-src/pages` and the prototype in `docs/prototype` and `docs/extension` decide what the product does and how it looks.
- The prototype is the visual and functional reference of the implementation.
- No solution is invented that differs from the accepted plan or the prototype.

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

## Effect

This repository uses the Effect TypeScript library. The project skill for Effect lives at `.agents/skills/effect-ts/SKILL.md`, and an agent opens it first when its work touches Effect.

Before any Effect code is written or reviewed, read `node_modules/effect/AGENTS.md` completely, and follow the links in it where it says to. The guide ships with the pinned Effect release, so it describes the exact API of this checkout.

When the guide does not answer a question about an API or a concept, read the source under `node_modules/effect/src`.

## Munkaszabály

- **Ha valami nem megy / hibát ad / nem úgy működik, ahogy várnánk: kötelező utánanézni a weben** (keresés + hivatalos dokumentáció, GitHub issue, fórum), mielőtt találgatnánk vagy tovább próbálkoznánk. A találgatás helyett dokumentált megoldás kell. Ezt a szabályt minden al-ágensnek is át kell adni a feladatkiírásban.

## Segítség kérése — codex-delegate

- Ha a koordinátornak segítségre van szüksége (tanácsadás / másodvélemény, vagy kódolási részfeladat), `codex-delegate`-tal indíthat OpenAI Codex agentet: model `gpt-6.3-astra`, effort `medium` (a `~/.codex/config.toml` alapértelmezése épp ez). Előtte a `codex-delegate` skillt el kell olvasni és az útmutatója szerint járni el.
- Mindig internetes eléréssel indítsd: a `relay.mjs`-nek add meg a `--web-search live` és a `--network-access` kapcsolókat (`--model gpt-6.3-astra --effort medium`).
- Advisor mellett kódolhat is: a write-capable (`workspace-write`) sandbox az alapértelmezés; a relay soha nem commitol — az eredményt (`result.json` + diff) a koordinátor ellenőrzi, futtatja a kapukat, és szükség esetén commitol.
- **Kötelező, eltérés és kérdés nélkül:** minden `codex-delegate` futás így indul, és a koordinátor ezt soha nem kérdezi meg újra, nem javasol helyette mást, és nem tér el tőle:
  - kódoló vagy fájlt író futás: `--model gpt-6.3-astra --effort medium --web-search live --sandbox workspace-write --network-access`;
  - csak olvasó futás (review, advisor, leltár): `--model gpt-6.3-astra --effort medium --web-search live --read-only`;
  - a `danger-full-access` mód tilos, és a `~/.codex/config.toml` nem módosítható a futás kedvéért;
  - egy félbeszakadt futás a saját sessionjében folytatódik (`--session <threadId>` delta-brieffel), ugyanezekkel a kapcsolókkal.

## Review Desk merge token

- A `merge-pr.ts` és a `local-ci.ts` által kért `REVIEW_DESK_CI_STATUS_TOKEN` a `gh` saját tokenje: `REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)" bun _github/scripts/commits/merge-pr.ts <pr>`. A `gh` fiók `repo` scope-ja fedi a commit statust. Ezt soha nem kérdezem meg a felhasználótól, és a tokent soha nem írom ki.

## Nincs szabályszegés

- A felhasználó parancsát pontosan úgy hajtom végre, ahogy kimondta. Nem írom felül, nem cserélem le mással, nem bővítem és nem szűkítem.
- A leírt szabályokat mindig betartom: ezt a fájlt, a munkaterület `AGENTS.md`-jét és a repository szabályait. Advisor, subagent vagy saját mérlegelés nem ad felmentést alóluk.
- Ha egy parancs nem világos, vagy ütközik egy leírt szabállyal, megállok és megkérdezem a felhasználót, nem döntök helyette.

## A tulajdonos szabályai a munkára (2026-12-19)

- **A tulajdonos üzenete soha nem kerül szó szerint sehova.** Issue, komment, PR, commit üzenet, dokumentáció és brief a tulajdonos döntésének tartalmát semleges, saját megfogalmazásban rögzíti. Idézet, beillesztett üzenet, blockquote és a tulajdonos szavaira hivatkozó zárójel tilos.
- **Időzítő nem takarhat el hibát.** Hibajavításként nem kerülhet a kódba vagy a tesztbe új `setTimeout`, `setInterval`, sleep, `waitForTimeout`, valós órára épülő határidő (`performance.now()`, `Date.now()`) vagy megemelt timeout. Kivétel csak ott lehet, ahol ellenőrizhető közösségi ajánlás támasztja alá, a PR-ban forrással. A kiváltott időzítő nem kerül vissza.
- **Beállítható érték nincs a kódban.** Minden beállítható érték a kódon kívüli konfigurációban van, területenként egy helyen, ahol nem kell keresni. A test-kit konfigurációja a `packages/test-kit/config/` mappa: a közös értékek a `shared.json`-ban, a próbák saját értékei a `<suite>.json`-ban. A #470 Javaslatában „Marad” és „Nem törlődik” jelölésű tételek változatlanok maradnak.
- **Billegő teszt nulláról íródik újra**, webes kereséssel. Előtte a gyökérokot mérés bizonyítja, és ha a hiba a termékben van, a termék javul.
- **Nincs külön issue a munka közben talált hibára.** A talált hiba annak az issue-nak a PR-jában javul, amelyiken a munka folyik, és az issue szövege rögzíti.
- **Nincs miniatűr PR.** Az egységeket külön ágensek, párhuzamosan és ütközés nélkül készítik, a kész, reviewzott munka biztonságosan összevonva kerül egy közös ágba, és arra fut a `merge-pr.ts`.
- **A reviewer javít.** A review minden megállapítását a reviewer maga javítja a gyökérokánál, és újrafuttatja az érintett kapukat.

## Köztes lépések

- A köztes lépéseket nem írom ki a felhasználónak.
