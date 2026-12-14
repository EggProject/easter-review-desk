# @easter-review-desk-mcp/server

The persistent Bun service of Review Desk. It lives in `apps/server`, and its manifest name is
`@easter-review-desk-mcp/server`.

## Purpose

The service runs independently of the sessions. It stores everything, serves the API and the web
build, and sends live updates to the open window.

## Owns

- The store: one SQLite database and one media folder.
- The upload, archive and image handling of submitted content.
- The review domain: intake, lifecycle, marks, batch state and queries.
- The HTTP API, the served HTML of an item, submissions, sessions and tasks.
- The live update stream of the open window.
- The runtime that starts and wires these parts.

## Does not own

- The API shape, the schemas and the tool shapes. They belong to
  `@easter-review-desk-mcp/contract`.
- The views of the application. They belong to `@easter-review-desk-mcp/web`.
- The stdio entry and the opening of the Chrome window. They belong to
  `@easter-review-desk-mcp/mcp`.
- The picture capture and the live-page submission of the browser. They belong to
  `@easter-review-desk-mcp/extension`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk-mcp/mark-engine`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.

## Layout

The package holds only `package.json` and `tsconfig.json` today. The planned layout is:

- `src/storage`, `src/uploads` and `src/media`
- `src/reviews`, `src/queries` and `src/events`
- `src/http`, `src/html` and `src/submissions`
- `src/sessions`, `src/tasks` and `src/runtime`
- `src/main.ts`
- `test/` with the same sub-folders.

## Entry points

- `src/main.ts` starts the service.
- The tests are entered per folder under `test/`.

## Commands

Run the package commands below from `apps/server`.

- The whole test suite: `bun run test`.
- Single test scripts:
  - `bun run test:storage`
  - `bun run test:zip`
  - `bun run test:images`
  - `bun run test:intake`
  - `bun run test:lifecycle`
  - `bun run test:marks`
  - `bun run test:batch-state`
  - `bun run test:queries`
  - `bun run test:media-http`
  - `bun run test:events`
  - `bun run test:server-smoke`
  - `bun run test:html-serving`
  - `bun run test:submissions`
  - `bun run test:sessions`
  - `bun run test:task-store`
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test scripts run from the package folder, `apps/server`. `bun run browser <feature>`
runs from the repository root and starts a suite of `packages/test-kit/browser/<feature>/` in a
real Chrome browser.

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- An API shape or another shared shape comes from the contract package. This package adds no
  second definition of it.
- The window, the views and the marks drawing are not implemented here. The owning package is named
  above.
