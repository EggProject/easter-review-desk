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
- The stdio entry belongs to `@easter-review-desk-mcp/mcp`.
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
  - `bun run test:zip` checks all 4096 names, sizes and hashes on an isolated memfs volume. A separate native filesystem case checks two full write batches and the following member. Both read a real ZIP and require exclusive creation.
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
- The views and the marks drawing are not implemented here. The owning package is named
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

A `chrome-extension://` origin with a 32-letter (a–p) ID is allowed on `POST /api/submissions/`
only. No flag names the extension.

## Server settings

Edit [config.json](config.json) and restart the process. The server decodes the JSON
with Effect Schema in [src/config.ts](src/config.ts). Every field is required.
Use null for an unset optional listener value. Unknown keys fail startup. Explicit
CLI flags override their matching listener values once. The data directory is
always required on the command line. From this package, run
`bun src/main.ts --data-dir ./data --port 0` for an available port.

| Field | Default and constraints |
| --- | --- |
| `listener.host`, `listener.port` | `127.0.0.1`, 3000. Use a DNS hostname or IP address without a scope ID. Ports are integers from 0 to 65535. |
| `listener.deskOrigin`, `listener.htmlOrigin`, `listener.htmlPort` | All null. The address and port rules above apply both to the file and to the final CLI values. |
| `protocols` | Both `http:` and `https:`. A nonempty subset restricts published origins. Use canonical origins and omit default ports. |
| `aliases`, `wildcardDestination` | The three local aliases above and `127.0.0.1`. The destination must be one of the selected aliases. Lists reject duplicates. |
| `wildcards` | Both `0.0.0.0` and `[::]` in URL notation. Neither can be a published origin or a trusted destination. |
| `version` | CLI semantic version `0.0.0`. |
| `idleSeconds` | Bun connection idle timeout in whole seconds from 0 to 255. Zero disables it. |
| `storage.database`, `storage.media` | Database filename (`store.sqlite`) and media directory (`media`) under the data directory. Use a single alphanumeric, underscore or hyphen name with a `.sqlite` suffix for the database. Directory names start with a letter or digit. Changing names selects different paths and does not migrate existing data. |
| `storage.intakePrefix`, `storage.archivePrefix`, `storage.submissionPrefix` | Staging directories use `.intake-`, `.archive-` and `.submission-`. Prefixes start with a dot, contain letters, digits, underscores or hyphens and end with a hyphen. |
| `storage.payload`, `storage.singleFile`, `storage.pictures` | Staged names default to `payload`, `file` and `pictures`. They follow the media directory naming rule. Intake and submission directories are hidden siblings of their destinations under the media directory. Each prefix and its payload or pictures label together may occupy up to 248 characters, leaving space for a hyphen and six random characters. |
| `storage.pictureExtension`, `storage.noFollow` | Stored submission keys require `.png` and media reads require `true` for symlink protection. |
| `archiveWriteConcurrency` | Positive integer limiting simultaneous exclusive writes of buffered ZIP members. Defaults to 4, capped by the available parallelism. |
| `archiveBatchChunks` | Streamed ZIP writes group 1 through 64 chunks. The default 64 preserves the original upper bound on buffered chunks. |
| `maxRequestBytes` | Positive safe integer, initially 9007199254740991 bytes. This transport limit must accommodate multipart overhead and ZIP files. The contract still requires ZIP above 5,000,000 bytes. |
| `extension.origin`, `extension.method`, `extension.submissionSuffix` | `chrome-extension://` allows valid Chrome IDs. Append one valid ID to restrict access to that extension. Only POST and the slash suffix on the contract submission route are accepted. |
| `frame.keyBytes`, `frame.tokenBytes` | Random HMAC key of 32 bytes (32 to 64) and independent random identifier of 16 bytes. The identifier must pass the contract FrameToken schema before listeners start. |
| `frame.cacheControl`, `frame.sandbox`, `frame.contentTypeOptions` | `no-store`, `sandbox allow-scripts`, `nosniff`. Cache control can add `, private`. The sandbox can add `; object-src 'none'`. Binding replies use the same cache rule. |
| `static.web`, `static.document`, `static.index` | Relative to src/runtime/static.ts, use `../../../web/dist/` and `../../../../packages/contract/openapi.json`. Both output names allow lowercase alphanumeric suffixes separated by hyphens. The index is `index.html`, a single HTML filename under the web output. Build the matching artifacts first. |
| `static.rootPath`, `static.indexPath`, `static.documentPath` | `/`, `/index.html`, `/openapi.json`. Use distinct single-segment paths excluding the frame binding route. Only rootPath can be the root. |
| `tests.pairConcurrency`, `tests.fanoutConcurrency` | Paired operations run with at least two slots. Fan-out tests start all competing operations with `unbounded`. |
| `tests.bunBodyLimit`, `tests.intakeBodyLimit` | The Bun baseline is 134217728 bytes. The intake fixture accepts 268435456 bytes by default. |
| `tests.recordingBytes`, `tests.blockBytes` | The 135266304-byte recording uses complete 1048576-byte blocks. Keep the recording above the baseline and below its multipart size. |
| `tests.recordingCrc32`, `tests.recordingSha256`, `tests.multipartBytes` | Expected CRC-32, SHA-256 and exact multipart length for the fixture filled with byte 37. Update these together if the recording size changes. The multipart length must fit below the intake limit. |
| `tests.archiveReadBytes` | Verification read size in bytes from 1 through 2147483647, initially 4194304. |
| `tests.disableLogger` | Disable HTTP request logging by default. Set false for fixture request logs on stderr. |
| `tests.shutdownMs`, `tests.disableListenLog` | Fixture shutdown grace in integer milliseconds from 0 (immediate) to 2147483647. Listen logging is disabled by default (true). Set false for addresses on stderr. Read the one JSON readiness line from stdout. |
