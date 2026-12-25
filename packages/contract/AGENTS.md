# @easter-review-desk/contract

The API shape package of Review Desk. It lives in `packages/contract`, and its manifest name is
`@easter-review-desk/contract`.

## Purpose

The package owns the API shape of the product: the Effect schemas, the typed HTTP groups, the MCP
tool shapes, the browser message contracts and the generated OpenAPI description. A change of the
API shape starts here.

## Owns

- The domain schemas.
- The typed HTTP groups, one group per folder under `src/http`.
- The MCP tool shapes.
- The browser message contracts of the extension and the Desk tab.
- The OpenAPI description and its generator.

## Does not own

- Running the API, the store and the served application. They belong to
  `@easter-review-desk/server`.
- The HTTP MCP endpoint and tool handlers belong to `@easter-review-desk/server`.
- The views of the application. They belong to `@easter-review-desk/web`.
- The picture capture and the live-page submission. They belong to
  `@easter-review-desk/extension`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk/mark-engine`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk/test-kit`.

## Layout

The package contains the following contract sources and evidence.

- `config.json` and its synchronous decoder in `src/config.ts`
- `src/domain`
- `src/http/<group>`
- `src/mcp`
- `src/extension`
- `src/frame`
- `src/openapi`
- `test/` with the same sub-folders
- `openapi.json` in the package root

## Entry points

- The package has no process entry. It is entered through the export map of `package.json`:
  `@easter-review-desk/contract/<path under src>` resolves to `src/<path>.ts`.
- `src/openapi/generate.ts` writes the OpenAPI description, and `bun run openapi:generate` starts
  it.
- The generated `openapi.json` stands in the package root.

## Commands

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `packages/contract` as the working directory.

- The whole test suite: `bun run test`.
- Single test scripts:
  - `bun run test:domain`
  - `bun run test:review-contract`
  - `bun run test:live-contract`
  - `bun run test:tool-contract`
  - `bun run test:capture-contract`
  - `bun run test:openapi`
- OpenAPI generation: `bun run openapi:generate`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test scripts run from the package folder, `packages/contract`.
`bun run browser <feature>` runs from the repository root and starts a suite of
`packages/test-kit/browser/<feature>/` in a real Chrome browser.
Follow [cleanup and recovery](../../.github/merge.md#cleanup-and-recovery) for browser
images, build caches, evidence copies and temporary worktrees.

## Capture message guards

`src/extension/guard.ts` checks the capture requests and replies without the Effect runtime, for the
bridge script that runs in every frame. It accepts exactly what `captureRequest` and `captureReply`
accept: a plain object with exactly its own keys, text fields, the known kinds, an ID within
`envelopeIdLength` and a PNG data URL. Change a schema and its guard together.
`test/extension/guard.test.ts` compares them for every accepted shape and every violated condition.
It reads `config.json` without the decoder of `src/config.ts`.

## Contract configuration

Edit `packages/contract/config.json`. The source export `contract/config` validates the
static JSON import with Effect Schema and freezes the result. Missing or extra keys,
wrong types, invalid values and conflicting bounds fail at import. All numeric settings
must be safe integers. Restart long-running processes and rebuild browser and extension
bundles after changes. Keep both ends of a wire contract in sync.

| Key | Default | Meaning and allowed values |
| --- | --- | --- |
| `frameNameBytes` | 65535 | ZIP member name budget in bytes, from 1 through the unsigned 16-bit ZIP maximum. Reducing this can exclude long paths. |
| `frameEscapeUnits` | 6 | JSON code units budgeted per name byte, at least the length of a Unicode escape. |
| `frameOverheadBytes` | 256 | Additional bytes for the UUID, round, token, proof and JSON syntax, at least 204. |
| `envelopeIdLength` | 100 | Positive maximum in UTF-16 code units for capture request and reply IDs. Marking limits remain separate. |
| `taskVersion` | `0.0.0` | Exact SemVer string accepted in MCP task poll and cancellation metadata. |
| `minHtmlPanes`, `maxHtmlPanes` | 1, 2 | Inclusive HTML pane counts, each 1 or 2 for the two pane IDs. Minimum cannot exceed maximum. |
| `openApiOutput` | `../../openapi.json` | Relative to `src/openapi/generate.ts`. Only a package-root `openapi.json` or `openapi-<suffix>.json` with lowercase ASCII letters or digits in each hyphen-separated suffix segment. Filename at most 255 characters. |
| `openApiIndent` | 2 | Spaces per JSON level, 0 through 10. Zero gives compact output. |
| `apiVersion` | `0.0.1` | SemVer in the generated document's `info.version`. |
| `openApiVersion` | `3.1.0` | OpenAPI 3.1 patch 0, 1 or 2. Serialization sets the patch for the same 3.1 schema dialect. |
| `reviewTestOrigin` | `http://localhost:3000` | In-memory review client only. Canonical HTTP or HTTPS origin without credentials, trailing slash, path, query or fragment. Port zero is invalid. |

The frame limit is `frameNameBytes * frameEscapeUnits + frameOverheadBytes`.
The result must be a safe integer. The browser counts UTF-16 code units before parsing
and the server applies the same number as a byte limit. Run `bun run openapi:generate`
and `bun run test:openapi` after changing panes, output settings or versions.
The contract tests include configuration checks. Independent wire goldens pin the shipped defaults.
Check the affected consumer builds in GitHub Actions.

HTML bounds cover MCP send, top-level upload states, review panes and any decision
panes present. Option bundles are independent. The full range preserves the original
OpenAPI bytes. Restricted ranges also publish the limits on upload and decision fields.

Fixed rules stay in source. Import route templates and prefixes from each HTTP group,
`FrameRound` and `frameReceiptLimit` from `frame/messages`, and `annotationContent`,
`NormalizedCoordinate` and `coordinateBounds` from `domain/mark`. Validation rejects
coordinates outside the closed unit interval. Views can clamp with the same bounds.

## Add a user preference

1. Add the key and its string value schema to `preferenceFields` in [fields.ts](src/http/preferences/fields.ts).
   The [HTTP contract](src/http/preferences/preferences.ts) derives both schemas from those fields.
   A full response includes every key, with `null` for an unset choice. A patch contains only changed keys
   and requires at least one value. Use `isPreferences` and `isPreferencesPatch` to reject extra fields.
2. Keep the cache key in the owning package's configuration. Theme and mode use
   [theme/config.json](../theme/config.json). The [language schema](src/domain/language.ts) defines the accepted codes.
   [i18n/config.json](../i18n/config.json) sets the language cache key and default.
   Use [resolvePreference](src/http/preferences/resolve.ts) to choose the first valid value from the server, cache and default.
3. Register the value handler and its cache clearing function with [webPreferences](../../apps/web/src/lib/preferences/handlers.ts)
   and [followPreferences](../../apps/extension/src/preferences/follow.ts). Clear each cache on identity changes.
   Each handler receives the full response. The shared event carries only `{ "kind": "preferences" }`.
4. Test valid and invalid values, partial writes and identity changes. See the
   [server migration and API checks](../../apps/server/test/auth/preferences/).

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- A change of an API shape, a tool shape or a message starts here, and the consuming packages
  follow it.
- `openapi.json` is the output of `src/openapi/generate.ts`. The generator is edited, and the
  output is regenerated.
- Genuine behaviour of a handler or a screen is not written here. This package holds the shape.
