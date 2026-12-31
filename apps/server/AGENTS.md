# @easter-review-desk/server

The persistent Bun service of Review Desk. It lives in `apps/server`, and its manifest name is
`@easter-review-desk/server`.

## Purpose

The service runs independently of the sessions. It stores everything, serves the API and the web
build, and sends live updates to the open window.

## Owns

- The store: one database (a SQLite file by default, or a PostgreSQL database) and one media folder.
- The upload, archive and image handling of submitted content.
- The review domain: intake, lifecycle, marks, batch state and queries.
- The HTTP API, the served HTML of an item, submissions, sessions and tasks.
- The live update stream of the open window.
- The runtime that starts and wires these parts.

- The server exposes Streamable HTTP at `/mcp`. Keep OAuth in Better Auth, tool registration in `src/mcp` and transport tests in `test/mcp`.
  Use the SDK's stateless transport for Codex clients initializing with 2025-06-18.
  Preserve 2026-07-28 discovery and apply the same OAuth resource and scope checks to both paths.

## Does not own

- The API shape, the schemas and the tool shapes. They belong to
  `@easter-review-desk/http-contract`, `@easter-review-desk/domain-schemas` and `@easter-review-desk/mcp-contract`.
- The views of the application. They belong to `@easter-review-desk/web`.
- The picture capture and the live-page submission of the browser. They belong to
  `@easter-review-desk/extension`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk/mark-target`, `@easter-review-desk/mark-anchor`
  and `@easter-review-desk/mark-drawing`.
- The shared test data in `@easter-review-desk/test-fixtures` and the launchers in
  `@easter-review-desk/browser-harness`. The test kit owns browser suites and golden inputs.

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

- From the repository root, build with `bun run build --filter='!./apps/deploy'` and start with
  `bun apps/server/src/main.ts --data-dir <directory>`. The host defaults to `127.0.0.1` and the
  port defaults to `3000`. Set `--host` and `--port` to override them. Port `0` chooses an available
  port. Each option may appear once. The process prints its bound URL after initialization and
  serves `/openapi.json`.
- Browser suites start a server for the feature under test, such as
  [the submissions server](test/submissions/browser.ts).
- The tests are entered per folder under `test/`.
- `--database postgres` selects PostgreSQL; [Database selection](#database-selection) lists its flags.

## Commands

The `test/**/browser*.ts` entries assemble the server layers for Chrome suites.
Keep reusable requests and fixture responses in `@easter-review-desk/test-fixtures`.
The root browser script `accounts.mts` runs `test:seed-browser-user` to seed a test account and
read its credentials and the server protocol version.

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `apps/server` as the working directory.

- The whole test suite: `bun run test`. It runs the suite on PGlite first and on SQLite last.
- Single test scripts:
  - `bun run test:storage`
  - `bun run test:pglite` runs the whole suite once on PGlite. Add a path to narrow it.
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
Follow [cleanup and recovery](../../.github/merge.md#cleanup-and-recovery) for browser
images, build caches, evidence copies and temporary worktrees.

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- An API shape or another shared shape comes from its public contract package. This package adds no
  second definition of it.
- The views and the marks drawing are not implemented here. The owning package is named
  above.

## Page loads and uploads

- The Desk snapshot and the event subscription share one lock with every publishing write. Unpacking,
  hashing and decoding an upload or a submission runs before that lock, under a second one-permit
  semaphore of `LiveEvents`, so one is prepared at a time and pages load meanwhile. A disconnect
  stops the preparation after the running decoder or file write and leaves no staged file. An
  archive is extracted as one such step. Saving a mark still decodes its picture under the lock.
- The HTML ticket is kept in the memory of the process, not in the database. It passes once, and a
  restart refuses the tickets issued before it.
- The snapshot is read with a plain `BEGIN`, so on SQLite it does not hold the write lock and the
  authentication connection can write meanwhile. Other transactions of the store start with
  `BEGIN IMMEDIATE` on SQLite; an authentication write fails with `database is locked` while one of
  them is open.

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

The released extension with a valid API key can read `GET /api/events` and `GET /api/preferences`.
For writes, the origin check allows `chrome-extension://` with a 32-letter (a–p) ID
only on `POST /api/submissions/`. No flag names the extension.

## Extension access after migration

Review the [access policy](../../openspec/changes/modernize-review-desk/specs/extension-access/spec.md)
and [language disclosure](../../openspec/changes/modernize-review-desk/specs/extension-language/spec.md)
before implementing OAuth. Authenticate the user before consent. Check the
client, resource, account and required permission on every request. Deny a
mismatch without returning data or changing state. Keep Desk sessions and
MCP grants separate. Never fall back to a legacy extension key.

Disclose the three base permissions separately from the optional limit change.

1. Submit marked material and select its target.
2. Receive the events needed by the extension.
3. Read the connected account's theme and colour mode.

Disclose automatic language following on the options page and side panel
before consent. For the first and every later `GET /api/extension/language`,
require all three base permissions plus valid consent covering that disclosure
for the same client, resource and account. A successful response is
`application/json` containing only `"hu"` or `"en"`. Reject a separate language
scope, silent expansion of an existing grant, language values in events or
general access to `/api/preferences`. The limit permission is neither required
nor sufficient for a language read.

Request `extension:draft-image-limit` separately and check it on every change
to that account's per-draft image limit. Accept integers from 1 to 100 inclusive
(default 20), with saving on or off, without a new web confirmation. Reject
invalid input without changing the last accepted value. This grant cannot
enable saving, confirm deletion or change other settings. Extension grants
never authorize decisions, account or key management, or MCP access.

## Store a user preference

Add the key and its string value schema to [the contract fields](../../packages/http-contract/src/http/preferences/fields.ts).
[fields.ts](src/auth/preferences/fields.ts) derives one nullable Better Auth user column per key.
At startup, `getMigrations` adds new columns to SQLite or PostgreSQL. Existing users start with
`null` until they choose a value. Run `test/auth/preferences` on both database drivers.

In the released API, `GET /api/preferences` returns the session user's or API key owner's values with `Cache-Control: no-store`.
Only a Desk session can send a same-origin `PATCH`. The [handler](src/auth/preferences/handler.ts) validates
the submitted keys, checks theme registration and calls `auth.api.updateUser`. Keep the Better Auth
update endpoint private. After a successful write, each listener receives a `preferences` event
without identity or value fields. Readers use their own credentials to fetch the latest values.

Register an applicator and cache clearing function in both clients as described in
[the contract guide](../../packages/contract/AGENTS.md#add-a-user-preference).
Keep each cache key in the package that applies the preference.

## Database selection

The store runs on SQLite unless `--database postgres` or `database.driver` selects PostgreSQL.
The media folder stays in the data directory with either database.

| Flag | Meaning |
| --- | --- |
| `--database` | `sqlite` or `postgres`. The default comes from `database.driver`. |
| `--postgres-host` | Host name, address or socket directory of the server. Required for PostgreSQL. |
| `--postgres-port` | Port of the server. The default comes from `database.postgres.port`. |
| `--postgres-database`, `--postgres-user` | Database and role names. Required for PostgreSQL. |
| `--postgres-password-file` | File that holds only the password. Trailing line breaks are dropped. Required for PostgreSQL. |

The password never appears on the command line, in the environment or in a log. A missing,
unreadable or empty password file, a missing or invalid flag, an unreachable server and a database
whose collation is not `C` stop the start-up with an error that names the flag or the cause. The
server opens no retry loop and no timer. A container waits for the healthy database instead.

The PostgreSQL database must use the `C` collation, so text sorts byte by byte as in SQLite.
`maxConnections` stays 1, because the writers rely on serialized transactions as with the single
SQLite connection. The client reads `BIGINT` values as JavaScript numbers and refuses values
outside the safe integer range.

### Stored decisions and labels

Migration 10 changes the old Hungarian optionless rejection label to the contract's
`noOptionLabel` in decisions and completed tasks. Historical empty labels stay empty
in storage. The existing readers that supplied a fallback now supply the neutral code.

Migration 11 reconstructs each closed batch from its own round, ordered frames and
user marks. It checks the original decision, round and task text before replacing
it with counts and ordered notes. Any mismatch rolls back the migration.
The `follow_decision` view and the shared decision reader omit absent optional fields.

Migration 12 gives a stored element mark with a zero area the whole element, as `review_send`
and `review_annotate` do when a mark names only a selector. Marks with an area stay as sent.

The optional `labels` query parameter on `GET /api/decisions` supplies the caller's
validated wording for that search. Without it, the response exposes the stored
batch structure. With it, searches match the rendered labels and the response
keeps the original six fields. The MCP adapter supplies its historical wording
for search, earlier decisions, snapshots and follow results. Check the complete
wire responses against the files in `test/mcp/tools/review-get/goldens`.

### Portable SQL and the dialect branches

Queries and migrations use SQL that both databases run the same way. Write camelCase aliases in
double quotes, compare `EXISTS` through `CASE WHEN ... THEN 1 ELSE 0 END`, use
`INSERT ... ON CONFLICT DO NOTHING`, and write a column type as `BIGINT` or `DOUBLE PRECISION`,
which SQLite maps to its integer and real affinities. The largest of several values is
`(SELECT MAX(column1) FROM (VALUES (a), (b)) AS x)`. Numbering that SQLite derived with `CAST`
of a text ID is done in TypeScript.

`sql.onDialectOrElse` appears only in these files, each for a reason the portable SQL cannot cover:

| File | Branch | Reason |
| --- | --- | --- |
| `src/storage/sql/json.ts` | JSON members, array elements, objects, arrays, parsing, text and validity | SQLite uses `json_extract`, `json_each`, `json_object`, `json_group_array`, `json()` and `json_valid`; PostgreSQL uses `->>`, `json_array_elements`, `json_build_object`, `json_agg`, `CAST AS json` and `IS JSON`. |
| `src/storage/sql/trigger.ts` | Creating and dropping a trigger | PostgreSQL runs a trigger body only through a PL/pgSQL function, and `DROP TRIGGER` names the table. |
| `src/storage/sql/columns.ts` | Whether a table has a column | SQLite lists columns with `pragma_table_info`; PostgreSQL with `information_schema.columns`. |

The tests add branches of their own only for test tables, catalog reads and a failing trigger:
`test/storage/concurrency.test.ts`, `test/storage/migrations.test.ts` and
`test/reviews/marks/annotation.test.ts`.

### Tests on both databases

PGlite stands in for the PostgreSQL server: the same dialect inside the test process, with no server.
`test/storage/test-store.ts` opens SQLite, or PGlite when `REVIEW_DESK_TEST_DATABASE` is
`pglite`. `bun run test` runs selected files on PGlite and then on SQLite.
GitHub Actions checks the SQLite report against the selection. The PGlite run skips the files in `tests.database.sqliteOnly`:
the SQLite WAL test, the SQLite write lock test and the runtime suite.
Task and submission event tests use a second connection on SQLite and read through the single PGlite client on PostgreSQL. `test/storage/dialects.test.ts` opens both databases in one test
and requires byte-identical API responses that match `test/storage/goldens/dialects.json`.
`test/storage/triggers.test.ts` checks each trigger and a foreign key violation, and
`test/storage/postgres.test.ts` checks the start-up failures of the PostgreSQL store without a server.
`test/runtime/database.test.ts` starts the built entry with bad database flags and an unreachable
server, and requires a non-zero exit that names the flag or the cause.

## Server settings

Edit [config.json](config.json) and restart the process. The server decodes the JSON
with Effect Schema in [src/config.ts](src/config.ts). Every field is required.
Use null for an unset optional listener value. Unknown keys fail startup. Explicit
CLI flags override their matching listener values once. The data directory is
always required on the command line. From this package, run
`bun src/main.ts --data-dir ./data --port 0` for an available port.

| Field | Default and constraints |
| --- | --- |
| `auth.apiKeyRateLimitEnabled` | Boolean, initially `false`. This disables Better Auth's per-key request limit for new and existing keys. Sign-in attempt limits still apply. |
| `listener.host`, `listener.port` | `127.0.0.1`, 3000. Use a DNS hostname or IP address without a scope ID. Ports are integers from 0 to 65535. |
| `listener.deskOrigin`, `listener.htmlOrigin`, `listener.htmlPort` | All null. The address and port rules above apply both to the file and to the final CLI values. |
| `protocols` | Both `http:` and `https:`. A nonempty subset restricts published origins. Use canonical origins and omit default ports. |
| `aliases`, `wildcardDestination` | The three local aliases above and `127.0.0.1`. The destination must be one of the selected aliases. Lists reject duplicates. |
| `wildcards` | Both `0.0.0.0` and `[::]` in URL notation. Neither can be a published origin or a trusted destination. |
| `version` | CLI semantic version `0.0.0`. |
| `idleSeconds` | Bun connection idle timeout in whole seconds from 0 to 255. Zero disables it. |
| `database.driver` | `sqlite` or `postgres`, initially `sqlite`. The `--database` flag overrides it. |
| `database.postgres.port`, `database.postgres.maxConnections`, `database.postgres.collation` | Default port 5432, one connection and the required `C` collation. Only the port can change. |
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
| `delivery.hashedFolder`, `delivery.hashedCacheControl`, `delivery.cacheControl` | `/assets/`, `public, max-age=31536000, immutable`, `no-cache`. The names under `/assets/` carry a checksum of the content, so the browser keeps them for a year. It checks every other static file, above all the page, on each visit. Each static answer has a weak `ETag`. A matching `If-None-Match` (compared weakly, also `*`) gets an empty 304 with `ETag`, `Cache-Control` and, for text files, `Vary`. |
| `delivery.gzipLevel` | 9, from 1 through 9. At the start the server compresses text, JSON and SVG files once with gzip and keeps the result in memory. A request whose `Accept-Encoding` names `gzip` without a zero quality value gets it, with `Content-Encoding` and `Vary: accept-encoding`. A request with a `Range` header gets the plain file, so it can be answered with 206. Restart the server after a new web build. |
| `tests.signInBytes` | 300000. The limit of the gzipped size of the built page and the `/assets/` files it names, which is what `/login` needs to start. The fonts and pictures that load after them are not counted. |
| `tests.pairConcurrency`, `tests.fanoutConcurrency` | Paired operations run with at least two slots. Fan-out tests start all competing operations with `unbounded`. |
| `tests.bunBodyLimit`, `tests.intakeBodyLimit` | The Bun baseline is 134217728 bytes. The intake fixture accepts 268435456 bytes by default. |
| `tests.recordingBytes`, `tests.blockBytes` | The 135266304-byte recording uses complete 1048576-byte blocks. Keep the recording above the baseline and below its multipart size. |
| `tests.recordingCrc32`, `tests.recordingSha256`, `tests.multipartBytes` | Expected CRC-32, SHA-256 and exact multipart length for the fixture filled with byte 37. Update these together if the recording size changes. The multipart length must fit below the intake limit. |
| `tests.archiveReadBytes` | Verification read size in bytes from 1 through 2147483647, initially 4194304. |
| `tests.database.variable`, `tests.database.pglite`, `tests.database.pgliteDirectory` | The environment variable `REVIEW_DESK_TEST_DATABASE`, its value `pglite` and the PGlite folder under the test data directory. |
| `tests.database.sqliteOnly` | Test file paths and globs the PGlite run skips. |
| `tests.disableLogger` | Disable HTTP request logging by default. Set false for fixture request logs on stderr. |
| `tests.shutdownMs`, `tests.disableListenLog` | Fixture shutdown grace in integer milliseconds from 0 (immediate) to 2147483647. Listen logging is disabled by default (true). Set false for addresses on stderr. Read the one JSON readiness line from stdout. |
