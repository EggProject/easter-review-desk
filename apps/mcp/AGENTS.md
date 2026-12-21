# @easter-review-desk/mcp

The stdio entry of Review Desk. It lives in `apps/mcp`, and its manifest name is
`@easter-review-desk/mcp`.

## Purpose

The package runs once per Claude Code session. It forwards typed calls to the server and returns a URL for each saved review.
The agent always shares that URL with the user. The MCP never opens a browser.

## Owns

- The stdio loop and its framing.
- The configuration: the server address arrives as a launch parameter.
- The session announcement carries only the identifier from `CLAUDE_CODE_SESSION_ID`.
- The tool handlers under `src/tools/<tool>`.
- The task answers that carry a decision back to the agent.
- The media upload of a file to the server.
- The skill and the registration of the tools.

## Does not own

- The HTTP API, the store and the served application. They belong to
  `@easter-review-desk/server`.
- The schemas, the HTTP group types and the MCP tool shapes. They belong to
  `@easter-review-desk/contract`.
- The views of the application. They belong to `@easter-review-desk/web`.
- The picture capture and the live-page submission. They belong to
  `@easter-review-desk/extension`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk/mark-engine`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk/test-kit`.

## Layout

- `src/main.ts` and `src/registration` start the product stdio server with its public tools, skill and Tasks
- `src/stdio/entry.ts`: the stdio server and its feature registration
- `src/config/server.ts`: the server address from the launch parameter
- `src/session`: the ID-only announcement during stdio registration
- `src/tools/<tool>`: one folder per tool
- `src/tools/review-send` returns the review URL based on `--server` and the notification outcome
- `src/media/download`: the download of the mark pictures that `review_get` returns
- `src/skill`: the served skill (`SKILL.md`) and its registration
- `src/tasks` adapts MCP Tasks requests and results to the server's durable follow tasks
- `test/` with `integration`, `stdio`, `session`, `tools/<tool>` and `skill`

## Entry points

- From the repository root, run `bun apps/mcp/src/main.ts --server <address>` with
  `CLAUDE_CODE_SESSION_ID` set. The owner installs the extension once in their everyday Chrome for HTML marking and live submissions.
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

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- The stdio entry forwards typed calls. It keeps no store and runs no API of its own.
- The tool shapes come from the contract package. A handler here adds no second definition of one.
- The server package serves the application at the configured address.

## MCP settings

Edit `apps/mcp/config.json`. Bun imports this JSON at module load and embeds it
in bundles. Restart source processes or rebuild bundles after an edit.
`src/config.ts` decodes the complete file once with Effect Schema and freezes
the result. All keys are required. Unknown keys fail startup.

| Key | Default | Meaning and accepted values |
| --- | --- | --- |
| protocolVersion | `2026-07-28` | Only modern revision supported by the pinned SDK and the tool and task envelopes. Also used by test clients. |
| legacy | `reject` | Only rejection is allowed. Legacy initialization must fail. |
| redirect | `error` | Every Desk fetch refuses redirects, even if a caller requests following them. |
| pictureMode | `"600"` | Three octal digits. Only owner read and write are allowed for downloaded pictures. |
| picturePrefix | `review-crops-` | Temporary directory prefix of 1 to 249 ASCII letters, digits, underscores or hyphens, starting with a letter or digit. Leave six bytes for the unique suffix. |
| pictureExtension | `.png` | Local PNG suffix, case insensitive. Wire keys keep their original spelling. |
| skillUri | `skill://review-desk/SKILL.md` | Skill read address in discovery instructions. Use the skill scheme, a lowercase alphanumeric authority with optional internal hyphens, and one Markdown filename with an ASCII alphanumeric, underscore or hyphen stem and lowercase .md suffix. |
| projectAddress | `http://127.0.0.1:0` | Stdio test project only. Use canonical IPv4 loopback HTTP with port zero and no trailing slash. The test harness sends requests to a separate local fixture. |
| minify | `true` | Boolean passed to Bun when building integration test entries. |
| idleTimeoutSeconds | `0` | Submission fixture connection idle limit in whole seconds from 0 to 255. Zero disables expiry. |
| disableLogger | `true` | Boolean controlling HTTP logging in the changes, follow and review-get fixtures. |

The launch flag `--server` supplies the required HTTP or HTTPS address.
`CLAUDE_CODE_SESSION_ID` supplies the session identity. Announcements include
only the ID. Neither input has a fallback. The server never opens a browser.

`packages/contract/config.json` supplies `taskVersion` (SemVer, initially
`0.0.0`) for server and task metadata and `minHtmlPanes` and `maxHtmlPanes`
(inclusive, initially 1 and 2). The contract also owns route templates,
task polling and the single 5,000,000-byte raw upload limit. Multiple files
and HTML require ZIP. Test listeners and stdio runners use the shared
`fixtures` and `stdio` settings in `packages/test-kit/config/shared.json`.
