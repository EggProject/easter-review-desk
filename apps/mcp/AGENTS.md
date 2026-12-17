# @easter-review-desk-mcp/mcp

The stdio entry of Review Desk. It lives in `apps/mcp`, and its manifest name is
`@easter-review-desk-mcp/mcp`.

## Purpose

The package runs once per Claude Code session. It forwards typed calls to the server and opens the
local Chrome app window on the address the server serves the application at.

## Owns

- The stdio loop and its framing.
- The configuration: the server address arrives as a launch parameter.
- The session announcement carries only the identifier from `CLAUDE_CODE_SESSION_ID`.
- The opening of the Chrome window.
- The tool handlers under `src/tools/<tool>`.
- The task answers that carry a decision back to the agent.
- The media upload of a file to the server.
- The skill and the registration of the tools.

## Does not own

- The HTTP API, the store and the served application. They belong to
  `@easter-review-desk-mcp/server`.
- The schemas, the HTTP group types and the MCP tool shapes. They belong to
  `@easter-review-desk-mcp/contract`.
- The views of the application. They belong to `@easter-review-desk-mcp/web`.
- The picture capture and the live-page submission. They belong to
  `@easter-review-desk-mcp/extension`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk-mcp/mark-engine`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.

## Layout

- `src/main.ts` and `src/registration` start the product stdio server with its public tools, skill and Tasks
- `src/stdio/entry.ts`: the stdio server and its feature registration
- `src/config/server.ts`: the server address from the launch parameter
- `src/session`: the ID-only announcement during stdio registration
- `src/window/launch`: the opening of the Chrome window
- `src/window/control`: the shared Chrome window's profile reservation, lifetime and focus
- `src/tools/<tool>`: one folder per tool
- `src/tools/desk-open`: opens the requested view or asks the server to redirect the focused window
- `src/media/download`: the download of the mark pictures that `review_get` returns
- `src/skill`: the served skill (`SKILL.md`) and its registration
- `src/tasks` adapts MCP Tasks requests and results to the server's durable follow tasks
- `test/` with `integration`, `stdio`, `session`, `tools/<tool>`, `window` and `skill`

## Entry points

- From the repository root, run `bun apps/mcp/src/main.ts --server <address>` with
  `CLAUDE_CODE_SESSION_ID` set. Build the unpacked Chrome extension before opening a Desk window.
- `startStdio` in `src/stdio/entry.ts` starts the stdio server with the features a caller registers.
  A focused stdio test names its feature module
  (`test/tools/<tool>/feature.ts`), and `packages/test-kit/src/stdio/feature-entry.ts` starts the
  server with it.
- The tests are entered per folder under `test/`.

## Commands

Run the package commands below from `apps/mcp`.

- The whole test suite: `bun run test`.
- Single test scripts:
  - `bun run test:stdio`
  - `bun run test:sessions`
  - `bun run test:chrome-launch`
  - `bun run test:review-send`
  - `bun run test:review-get`
  - `bun run test:tool-changes`
  - `bun run test:mcp-tasks`
  - `bun run test:decisions-search`
  - `bun run test:submission-tools`
  - `bun run test:skill`
  - `bun run test:mcp-smoke`
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test scripts run from the package folder, `apps/mcp`. `bun run browser <feature>` runs
from the repository root and starts a suite of `packages/test-kit/browser/<feature>/` in a real
Chrome browser.

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- The stdio entry forwards typed calls. It keeps no store and runs no API of its own.
- The tool shapes come from the contract package. A handler here adds no second definition of one.
- The window is opened here, and the application in it is served by the server package.
