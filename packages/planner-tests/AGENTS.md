# @easter-review-desk/planner-tests

Use this package to verify how CI selects and runs affected checks.
The root check `ci-affected` owns the Vitest files under `test`.
Run a focused file here with `mise exec -- bun run test:ci-affected test/files.test.ts`.

- `src/planner-tests.ts` locates the repository independently of the caller's directory.
- `src/workspace.ts` reads the registered manifests. `src/fixture.ts` builds isolated Git repositories.
- `src/client-fixture.ts` models a shared client dependency.
- `src/coverage.ts` compares the expected consumers, the plan and the executed files.

Keep selection fixtures deterministic. Use a private local Turbo cache and remove each
temporary repository. Check both the base and head graphs when a consumer moves.
Keep the root report separate from the test kit report.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
