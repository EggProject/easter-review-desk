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

- `src/storage` (with its migrations), `src/uploads` (with the archive checks) and `src/media`
  (files and images)
- `src/reviews` (`intake`, `lifecycle`, `marks`, `batch`), `src/queries` and `src/events`
- `src/http` (one folder per route group), `src/html` and `src/submissions`
- `src/sessions` (the ID-only session store and its migration)
- `src/tasks` (the follow tasks and their migrations)
- `test/` with the same sub-folders, and `test/decision-history` for the decision log suite

`src/runtime` wires the persistent store, handlers and listener.

## Entry points

- From the repository root, build with `bun run build` and start with
  `bun apps/server/src/main.ts --data-dir <directory>`. The host defaults to `127.0.0.1` and the
  port defaults to `3000`. Set `--host` and `--port` to override them. Port `0` chooses an available
  port. Each option may appear once. The process prints its bound URL after initialization and
  serves `/openapi.json`.
- Browser suites can use their feature fixture entry at `test/<feature>/serve.ts`.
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

## Server addresses

For local use run `bun src/main.ts --data-dir ./data --host 127.0.0.1 --port 3000` from this package.
The concrete listener name or IP, localhost, 127.0.0.1 and [::1] use the actual bound port
(including when requesting port 0). Wildcard binds 0.0.0.0 and :: grant no destination.

For example, behind a Tailscale proxy preserving Host, run
`bun src/main.ts --data-dir ./data --host 127.0.0.1 --port 3000 --desk-origin https://desk.example.ts.net --html-origin https://html.example.ts.net`.
Each published address is a canonical HTTP(S) origin without a trailing slash. Use distinct authorities.
Startup fails if a Host value would identify both Desk and HTML or two different origins.
This includes local aliases and explicit default ports such as :443 for HTTPS.
The HTML address serves only bundles and frame binding. The Desk address supplies the frame parent.
Forwarding headers grant no access. Without `--html-port`, both addresses share one listener.

For two loopback listeners, use `--host 127.0.0.1 --port 48051 --html-port 45873` with
both published origins. The ports must differ. Desk and its local aliases use the first
port for the web app and API. The second accepts only the published HTML Host for bundles
and frame binding. Both listeners share one process and data folder. See the
[tailnet deployment guide](../../docs/deployment/tailnet.md) for the complete command.

Supply `--extension-id` once with the 32 lowercase letters (a–p) shown for the installed
extension at `chrome://extensions` to allow its origin on `POST /api/submissions/` only.
