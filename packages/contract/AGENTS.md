# @easter-review-desk-mcp/contract

The API shape package of Review Desk. It lives in `packages/contract`, and its manifest name is
`@easter-review-desk-mcp/contract`.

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
  `@easter-review-desk-mcp/server`.
- The stdio loop and the tool handlers. They belong to `@easter-review-desk-mcp/mcp`.
- The views of the application. They belong to `@easter-review-desk-mcp/web`.
- The picture capture and the live-page submission. They belong to
  `@easter-review-desk-mcp/extension`.
- The HTML anchoring and drawing code. It belongs to `@easter-review-desk-mcp/mark-engine`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.

## Layout

The package holds only `package.json` and `tsconfig.json` today. The planned layout is:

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
  `@easter-review-desk-mcp/contract/<path under src>` resolves to `src/<path>.ts`.
- `src/openapi/generate.ts` writes the OpenAPI description, and `bun run openapi:generate` starts
  it.
- The generated `openapi.json` stands in the package root.

## Commands

Run the package commands below from `packages/contract`.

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

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- A change of an API shape, a tool shape or a message starts here, and the consuming packages
  follow it.
- `openapi.json` is the output of `src/openapi/generate.ts`. The generator is edited, and the
  output is regenerated.
- Genuine behaviour of a handler or a screen is not written here. This package holds the shape.
