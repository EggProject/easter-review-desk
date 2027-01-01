# @easter-review-desk/server

The persistent Bun service of Review Desk. It lives in `apps/server`, and its manifest name is
`@easter-review-desk/server`.

## Purpose

The service runs independently of the sessions. It stores everything, serves the API and the web
build, and sends live updates to the open window.

## Owns

- The process that serves the HTTP and MCP handlers from `@easter-review-desk/hyper-transport`.
- The runtime that connects the server packages, serves the built client and starts the listener.
- The server exposes Streamable HTTP at `/mcp`. Keep OAuth in Better Auth, tool registration in `../../packages/hyper-transport/src/mcp` and transport tests in `test/mcp`.
  Use the SDK's stateless transport for Codex clients initializing with 2025-06-18.
  Preserve 2026-07-28 discovery and apply the same OAuth resource and scope checks to both paths.

## Does not own

- [Storage](../../packages/storage/AGENTS.md) manages the PostgreSQL store, migrations and media files.
- [Identity](../../packages/identity/AGENTS.md) verifies sessions, API keys, OAuth grants and HTML tickets.
- [Submission access](../../packages/submission-access/AGENTS.md) checks extension targets against the shared Desk.
- [Review operations](../../packages/review-operations/AGENTS.md) handles intake, archives, images, lifecycle, marks, queries, submissions and tasks.
- [Event delivery](../../packages/event-delivery/AGENTS.md) publishes committed changes and supplies snapshots.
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

- `../../packages/hyper-transport/src/http` groups handlers by route. `../../packages/hyper-transport/src/html` serves HTML files and binds frames.
- `../../packages/hyper-transport/src/mcp` registers the tools and adapts their requests and responses.
- `src/runtime` configures the services, migrations and listeners. Supply the web build and the OpenAPI document as files.
- `test/` holds the server and integration suites. Keep the decision log suite in `test/decision-history`.

## Entry points

- From the repository root, build with `bun run build --filter='!./apps/deploy'` and start with
  the [PostgreSQL connection flags](#postgresql-connection) and a data directory. The host defaults to `127.0.0.1` and the
  port defaults to `3000`. Set `--host` and `--port` to override them. Port `0` chooses an available
  port. Each option may appear once. The process prints its bound URL after initialization and
  serves `/openapi.json`.
- Browser suites start a server for the feature under test, such as
  [the submissions server](test/submissions/browser.ts).
- The tests are entered per folder under `test/`.

## Commands

The `test/**/browser*.ts` entries assemble the server layers for Chrome suites.
Keep reusable requests and fixture responses in `@easter-review-desk/test-fixtures`.
The root browser script `accounts.mts` runs `test:seed-browser-user` to seed a test account and
read its credentials and the server protocol version.

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `apps/server` as the working directory.

- The whole test suite: `bun run test`. Each selected file runs once.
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
  hashing and decoding run before that lock. HTTP and MCP writers share a lock per review.
  Independent uploads and submissions can prepare their files concurrently. A disconnect
  stops the preparation after the running decoder or file write and leaves no staged file. An
  archive is extracted as one such step. Saving a mark still decodes its picture under the lock.
- The HTML ticket is kept in the memory of the process, not in the database. It passes once, and a
  restart refuses the tickets issued before it.
- The application store serializes transactions on one PostgreSQL connection. Better Auth uses its own
  pool so that a session can refresh while a Desk snapshot is being read.

## Server addresses

To listen locally, add `--host 127.0.0.1 --port 3000` to the [server command](#postgresql-connection).
The concrete listener name or IP, localhost, 127.0.0.1 and [::1] use the actual bound port
(including when requesting port 0). Wildcard binds 0.0.0.0 and :: grant no destination.

Behind a Tailscale proxy that preserves Host, add
`--desk-origin https://desk.example.ts.net --html-origin https://html.example.ts.net`.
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
For `POST /api/submissions/`, the origin check accepts a Chrome origin with a 32-letter (a–p) ID matching the submission settings.

On the Desk listener, `POST /api/auth/oauth2/token` accepts a Chrome origin
only when it matches one of the two entries in `auth.extensionOrigins`.
The [Chrome measurements](../../docs/evidence/issue-130/manifest.json) identify
the installed and unpacked builds. Verify both with `chrome.identity.getRedirectURL()`
when the package or its installation path changes. Never infer a new registration
from a request. Keep the HTML listener separate.
The application still submits with a key until the extension switches to OAuth.

An extension may omit both targets. An empty identifier returns 400. Every supplied session and issue must appear in the shared Desk snapshot when the operation saves the submission. If either target is missing, return 403 without storing the submission or publishing an event. Desk sessions can still introduce labels.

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
[fields.ts](../../packages/identity/src/auth/preferences/fields.ts) derives one nullable Better Auth user field per key.
Add its PostgreSQL column in a [new migration](../../packages/storage/AGENTS.md#add-a-desk-migration).
Existing users start with `null` until they choose a value. Run `test/auth/preferences` after a change.

In the released API, `GET /api/preferences` returns the session user's or API key owner's values with `Cache-Control: no-store`.
Only a Desk session can send a same-origin `PATCH`. The [handler](../../packages/identity/src/auth/preferences/handler.ts) validates
the submitted keys, checks theme membership through `@easter-review-desk/theme-registry/theme-registry`
and calls `auth.api.updateUser`. Keep the Better Auth
update endpoint private. After a successful write, each listener receives a `preferences` event
without identity or value fields. Readers use their own credentials to fetch the latest values.

Register an applicator and cache clearing function in both clients as described in
[the contract guide](../../packages/contract/AGENTS.md#add-a-user-preference).
Keep each cache key in the package that applies the preference.

## PostgreSQL connection

Use PostgreSQL 16 or later with the `C` collation. The deployment images pin PostgreSQL 17.
Set `PG_PASSWORD_FILE` to the path of a file containing the database role's password.
For a local database named `review_desk`, start the server from the repository root.

```sh
mise exec -- bun apps/server/src/main.ts --data-dir ./data \
  --postgres-host 127.0.0.1 --postgres-database review_desk --postgres-user review_desk \
  --postgres-password-file "$PG_PASSWORD_FILE"
```

The data directory holds `auth.env` and the media folder. Keep both when restarting the server.

| Flag | Meaning |
| --- | --- |
| `--postgres-host` | Host name, address or socket directory of the server. Required for PostgreSQL. |
| `--postgres-port` | Port of the server. The default comes from `database.postgres.port`. |
| `--postgres-database`, `--postgres-user` | Database and role names. Required for PostgreSQL. |
| `--postgres-password-file` | File that holds only the password. Trailing line breaks are dropped. Required for PostgreSQL. |

The password never appears on the command line, in the environment or in a log. A missing,
unreadable or empty password file, a missing or invalid flag, an unreachable server and a database
whose collation is not `C` stop the start-up with an error that names the flag or the cause. The
server opens no retry loop and no timer. A container waits for the healthy database instead.

The `C` collation sorts text byte by byte. Keep `maxConnections` at 1 for serialized writes.
The client reads `BIGINT` values as JavaScript numbers and rejects values outside the safe integer range.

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

### PostgreSQL queries and migrations

Quote camelCase aliases. The helpers under `../../packages/storage/src/storage/sql/` read JSON fields with `->>`,
build ordered arrays with `json_agg`, inspect `information_schema.columns` and install PL/pgSQL
trigger functions. Use numbered migrations for schema and data changes.

At startup, `src/runtime/store.ts` supplies the [released steps](../../packages/storage/AGENTS.md#add-a-desk-migration)
and the SHA-256 digest of the archived batch reader. Keep that reader unchanged.
The server and administrator command both call `prepareStore` in `src/runtime/prepare.ts`.
It verifies the schema, rows and history and commits all pending steps before either command opens authentication.
Only then can the server bind its listeners or the administrator command prompt for a password.
On migration failure, stderr reports only the version and error kind. The version is null for errors outside a numbered step.
If verification fails, inspect the reported version and the database against the corresponding release.
Never delete history or change the adopted count to retry an upgrade.

### Storage tests

`test/storage/test-store.ts` creates a private PGlite cluster for each fixture. Single-scope tests
use a transient cluster. Restart tests persist the cluster on close. The process tests in
`test/runtime` connect the built server and the identity pool through a private Unix socket.
The `docker-deploy` browser suite and the Compose tests refresh an old session while another
connection locks the submission table in the same PostgreSQL database. The submission and task
tests observe PostgreSQL notifications at commit before querying the stored rows.

Keep the original v0.61.0 fixture intact. `test/storage/upgrade.test.ts` checks both 11 and 12
adopted entries, with the original rows and with additional HTML and text marks.
`upgraded-reference.ts` records the expected schema, themes, responses and mark dimensions.
Compare all other fields, permissions, errors and media bytes with the original data.
`migrations.test.ts` interrupts the last step and reopens both an empty and a populated store.
Use PGlite for migration SQL and the Effect test layer in `upgrade-layer.test.ts` to check
account data, review and submission readers and media without a database.
Check the byte-identical API
responses of persisted and transient clusters against `test/storage/goldens/dialects.json`.
`test/storage/triggers.test.ts` checks each trigger and a foreign key violation, and
`test/storage/postgres.test.ts` checks the start-up failures of the PostgreSQL store without a server.
`test/runtime/database.test.ts` starts the built entry with bad database flags and an unreachable
server, and requires a non-zero exit that names the flag or the cause.

## Server settings

Edit [config.json](config.json) and restart the process. The server decodes the JSON
with Effect Schema in [the transport decoder](../../packages/hyper-transport/src/config.ts) through [the server settings](src/settings.ts). Every field is required.
Use null for an unset optional listener value. Unknown keys fail startup. Explicit
CLI flags override their matching listener values once. The data directory is
always required on the command line. Add `--port 0` to the [server command](#postgresql-connection) for an available port.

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
| `database.postgres.port`, `database.postgres.maxConnections`, `database.postgres.collation` | Default port 5432, one connection and the required `C` collation. Only the port can change. |
| `storage.media` | Media directory under the data directory. Default `media`. Use a single directory name of up to 255 letters, digits, underscores or hyphens, starting with a letter or digit. |
| `storage.intakePrefix`, `storage.archivePrefix`, `storage.submissionPrefix` | Staging directories use `.intake-`, `.archive-` and `.submission-`. Prefixes start with a dot, contain letters, digits, underscores or hyphens and end with a hyphen. |
| `storage.payload`, `storage.singleFile`, `storage.pictures` | Staged names default to `payload`, `file` and `pictures`. They follow the media directory naming rule. Intake and submission directories are hidden siblings of their destinations under the media directory. Each prefix and its payload or pictures label together may occupy up to 248 characters, leaving space for a hyphen and six random characters. |
| `storage.pictureExtension`, `storage.noFollow` | Stored submission keys require `.png` and media reads require `true` for symlink protection. |
| `archiveWriteConcurrency` | Positive integer limiting simultaneous exclusive writes of buffered ZIP members. Defaults to 4, capped by the available parallelism. |
| `archiveBatchChunks` | Streamed ZIP writes group 1 through 64 chunks. The default 64 preserves the original upper bound on buffered chunks. |
| `mediaReadBytes` | Read at most this many bytes at a time from the open media file. Use a positive safe integer. The default is 65,536 bytes. The last read stops at the end of the requested range. |
| `maxRequestBytes` | Positive safe integer, initially 9007199254740991 bytes. This transport limit must accommodate multipart overhead and ZIP files. The contract still requires ZIP above 5,000,000 bytes. |
| `auth.extensionOrigins` | Two distinct exact Chrome origins. Each maps to its own `https://<id>.chromiumapp.org/` callback for the public client. |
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
| `tests.pgliteDirectory` | Directory for the cluster archive and the password file in each private test folder. Default `pglite`. |
| `tests.pgliteMaxConnections` | Positive connection limit for the private test socket. The default 4 allows the server, identity pool, reader and account fixture to connect. |
| `tests.disableLogger` | Disable HTTP request logging by default. Set false for fixture request logs on stderr. |
| `tests.shutdownMs`, `tests.disableListenLog` | Fixture shutdown grace in integer milliseconds from 0 (immediate) to 2147483647. Listen logging is disabled by default (true). Set false for addresses on stderr. Read the one JSON readiness line from stdout. |
