# @easter-review-desk/mark-engine

This workspace holds integration tests for HTML marking. It has no production exports.
The tests in `test/` exercise the public entries of `@easter-review-desk/mark-target`,
`@easter-review-desk/mark-anchor` and `@easter-review-desk/mark-drawing`.
`test/frame-test-page.ts` supplies an isolated page and `test/html-anchor/serve.ts`
loads the same functions in a real frame. Keep the fixture in sync with their imports.
Protect the existing HTML sample, captured data and expected colours.
See the [marking configuration](../mark-drawing/AGENTS.md#marking-configuration).

## Commands

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `packages/mark-engine` as the working directory.

- The whole test suite: `bun run test`.
- The single test script: `bun run test:mark-engine`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test script runs from the package folder, `packages/mark-engine`.
`bun run browser <feature>` runs from the repository root and starts a suite of
`packages/test-kit/browser/<feature>/` in a real Chrome browser.
Follow [cleanup and recovery](../../.github/merge.md#cleanup-and-recovery) for browser
images, build caches, evidence copies and temporary worktrees.

## Rules

Follow [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep all marking behaviour in its owning workspace and use public package entries in tests.
