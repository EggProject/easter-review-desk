# @easter-review-desk-mcp/mark-engine

The shared HTML marking package of Review Desk. It lives in `packages/mark-engine`, and its
manifest name is `@easter-review-desk-mcp/mark-engine`.

## Purpose

The package holds the HTML anchoring and drawing code shared by the framed viewer of the web and
the live-page part of the extension.

## Owns

- The anchoring of a mark to the content of an HTML page.
- The drawing of a mark on that page.
- The code that both consumers load for this.

## Does not own

- The framed viewer and its messages. They belong to `@easter-review-desk-mcp/web`.
- The capture and the submission of a live page. They belong to
  `@easter-review-desk-mcp/extension`.
- The browser message contracts. They belong to `@easter-review-desk-mcp/contract`.
- The served HTML and the store. They belong to `@easter-review-desk-mcp/server`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.

## Layout

The package holds only `package.json` and `tsconfig.json` today. The planned layout is:

- `src/`
- `test/`

## Entry points

- The package has no process entry. It is entered through the export map of `package.json`:
  `@easter-review-desk-mcp/mark-engine/<path under src>` resolves to `src/<path>.ts`.
- The tests are entered under `test/`.

## Commands

Run the package commands below from `packages/mark-engine`.

- The whole test suite: `bun run test`.
- The single test script: `bun run test:mark-engine`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test script runs from the package folder, `packages/mark-engine`.
`bun run browser <feature>` runs from the repository root and starts a suite of
`packages/test-kit/browser/<feature>/` in a real Chrome browser.

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- The framed viewer and the live-page marking load the same code from here. A copy inside either
  consumer is a change in the wrong package.
- The package draws marks for an HTML page. A Desk view or a capture flow is not written here.
- A message that crosses between a page and the Desk tab is a shape of the contract package.
