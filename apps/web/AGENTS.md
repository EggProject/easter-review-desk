# @easter-review-desk-mcp/web

The Chrome application of Review Desk. It lives in `apps/web`, and its manifest name is
`@easter-review-desk-mcp/web`.

## Purpose

The package holds the views and the interactions that a person uses to review items. The views
are ported from the prototype in `docs/prototype`, and the application is bound to the server.

## Owns

- The screens of the application.
- The shared components, hooks and lib modules.
- The application shell and its build configuration.
- The client side of the server API and of the live update stream.

## Does not own

- The API shape, the schemas and the browser message contracts. They belong to
  `@easter-review-desk-mcp/contract`.
- The store, the API serving and the live updates themselves. They belong to
  `@easter-review-desk-mcp/server`.
- The HTML anchoring and drawing code that the framed viewer shares with the extension. It belongs
  to `@easter-review-desk-mcp/mark-engine`.
- The stdio entry and the opening of the Chrome window. They belong to
  `@easter-review-desk-mcp/mcp`.
- The picture capture and the live-page submission of the extension. They belong to
  `@easter-review-desk-mcp/extension`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk-mcp/test-kit`.

## Layout

- `index.html`, `src/main.tsx` and `src/App.tsx` start the application
- `src/index.css` holds the shared theme
- `src/screens` holds one file per screen: the queue (`inbox.tsx`), the picture pair
  (`review-image.tsx`), the variants, the text, the video, the series (`batch.tsx`), the HTML page,
  the decision log (`decisions.tsx`) and submissions (`submissions.tsx`). `src/App.tsx` opens the
  queue, all review viewers, the decision log and submissions using the server snapshot and desk state.
- `src/components` holds the shell, the queue parts (`components/inbox`), the decision log parts
  (`components/decisions`), the review parts grouped by item kind (`components/review/image`,
  `variants`, `text`, `video`, `batch`, `html`, and the shared mark parts in `marks`), and the
  registry components (`components/ui`, kept as the shadcn CLI wrote them and not linted)
- `src/hooks` holds the browser hooks
- `src/lib` holds the desk state, the snapshot handling and their tests
- `vite.config.ts` and `components.json` hold the build and the registry

## Entry points

- `index.html` starts the application in the browser.
- `src/main.tsx` mounts the application.
- `src/App.tsx` is the root component.
- The `@/*` alias points to `src/*`, as `tsconfig.json` sets it.

## Commands

Run the package commands below from `apps/web`.

- The whole test suite: `bun run test`.
- Single test scripts: `bun run test:text` and `bun run test:frame-messages`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test scripts run from the package folder, `apps/web`. `bun run browser <feature>` runs
from the repository root and starts a suite of `packages/test-kit/browser/<feature>/` in a real
Chrome browser.

## Rules

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- The screens are ported from `docs/prototype`, which decides their look and their interactions.
- A server shape or a tool shape used here comes from the contract package. A local second
  definition is a change in the wrong package.
- The capture of a picture and the marking of a live page are not written here. They belong to the
  extension package.
