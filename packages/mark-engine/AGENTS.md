# @easter-review-desk/mark-engine

The shared HTML marking package of Review Desk. It lives in `packages/mark-engine`, and its
manifest name is `@easter-review-desk/mark-engine`.

## Purpose

The package holds the HTML anchoring and drawing code shared by the framed viewer of the web and
the live-page part of the extension.

## Owns

- The anchoring of a mark to the content of an HTML page.
- The drawing of a mark on that page.
- The code that both consumers load for this.

## Does not own

- The framed viewer and its messages. They belong to `@easter-review-desk/web`.
- The capture and the submission of a live page. They belong to
  `@easter-review-desk/extension`.
- Browser messages belong to `@easter-review-desk/frame-messages` and
  `@easter-review-desk/extension-messages`. Mark fields come from `@easter-review-desk/domain-schemas`.
- The served HTML and the store. They belong to `@easter-review-desk/server`.
- Fixtures, golden inputs and test harnesses. They belong to `@easter-review-desk/test-kit`.

## Layout

- `src/anchor.ts`
- `src/config.ts`
- `src/frame-marks.ts`
- `src/page-marks.ts`
- `src/palette.ts`: the mark colours, decoded from `config.json` `palette`.
- `src/presented.ts`: calls back once a page change is on the screen, so a picture taken then shows it.
- `src/width.ts`
- `test/`

## Entry points

- The package has no process entry. It is entered through the export map of `package.json`:
  `@easter-review-desk/mark-engine/<path under src>` resolves to `src/<path>.ts`.
- The tests are entered under `test/`.

## Commands

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.
The package commands below use `packages/mark-engine` as the working directory.

- The whole test suite: `bun run test`.
- The single test script: `bun run test:mark-engine`.
- Typecheck: `bun run typecheck`.
- Lint: `bun run lint`.
- Build: `bun run build`.

The single test script runs from the package folder, `packages/mark-engine`.
`bun run browser <feature>` runs from the repository root and starts a suite of
`packages/test-kit/browser/<feature>/` in a real Chrome browser.
Follow [cleanup and recovery](../../.github/merge.md#cleanup-and-recovery) for browser
images, build caches, evidence copies and temporary worktrees.

## Rules

Follow the root type assertion ban and unit test every exported type guard as specified there.

- [The root AGENTS.md](../../AGENTS.md) and [the root REVIEW.md](../../REVIEW.md) hold the common
  rules. Follow them first.
- The framed viewer and the live-page marking load the same code from here. A copy inside either
  consumer is a change in the wrong package.
- The package draws marks for an HTML page. A Desk view or a capture flow is not written here.
- Import frame messages and capture messages from the public entries of their respective packages.

## Marking configuration

Edit `packages/mark-engine/config.json`, then check the affected jobs in GitHub Actions.
For a local reproduction, rebuild the extension
and restart the server and fixture services to refresh their browser scripts. The server bundles
the frame bootstrap at startup. The HTML anchor service serializes the same validated values
with the functions it inserts into the test frame.

`src/config.ts` validates the static import once per module load and freezes the result, including
the width list. Missing or extra fields, invalid types, unsupported values and inconsistent test
conditions throw at load time. All numeric values are safe integers. Pixel distances use CSS pixels.

| Key | Default | Meaning and allowed values |
| --- | --- | --- |
| timing.redrawMs | 250 | Redraw without an animation frame after 0 through 2147483647 ms. Zero schedules the timer on the next timer turn. |
| geometry.dragPx | 6 | Nonnegative minimum pointer travel for an area. At zero any movement qualifies. A stationary click still selects an element. |
| geometry.widthTolerancePx | 1 | Nonnegative inclusive difference for width matching. Zero requires equality. |
| geometry.edgeTolerancePx | 1 | Nonnegative allowance on each edge when finding an enclosing ancestor. Zero requires containment. |
| overlay.zIndex | 2147483647 | Layer stacking order, from -2147483648 through 2147483647. |
| overlay.shadowMode | closed | Shadow root mode, closed or open. Open exposes the drawing tree to page scripts. |
| overlay.visible | true | Boolean visibility of saved marks before the first marks message. The initial list is empty. Each message supplies its own visibility. |
| overlay.picking | false | Boolean initial input capture. Enabling picking also disables touch gestures until picking ends. |
| overlay.revealBlock | center | Scroll alignment along the block axis, start, center, end or nearest. |
| cancel.key | Escape | Exact KeyboardEvent.key, Escape, Enter, Backspace, Delete, space or one Unicode letter, number, punctuation character or symbol. Ctrl, Alt and Meta combinations pass through. |
| cancel.event | keydown | Cancel on keydown or keyup. Other events for the same key are still captured while picking. |
| palette.<colour>.value | as in `config.json` | The border and badge colour of a mark. The keys are exactly the contract's mark colour names: red, blue, green, yellow and purple. A mark without a colour, or with an unknown one, draws blue. |
| palette.<colour>.foreground | as in `config.json` | The badge number colour on that mark colour. |
| test.scrollOffsetPx | 120 | Test only. Nonnegative safe integer CSS pixels subtracted from the row offset in both the served frame and uploaded ZIP. Zero targets the row top. The browser clamps scrolling to the available range. |
| test.offeredWidthsPx | [390, 768, 1280] | Test only. Ordered, nonempty list of distinct positive widths. The first must exceed widthTolerancePx by at least two so both lower boundary probes are positive. |
| test.unmatchedWidthPx | 500 | Test only. Positive width outside every offered width's inclusive tolerance. |

`src/palette.ts` checks `palette` without Effect, so the frame bootstrap and the live content script
bundle it as plain values. Each entry has exactly `value` and `foreground`, and each is an
`oklch(L C H)` or `oklch(L C H / A)` colour of decimal numbers, with an optional percent sign on L,
C and A, separated by single spaces. The palette is the only source of the mark colours, and it
does not change with the theme.

The native export map stays in `package.json` under `exports`. Compiler ambient types stay in
`tsconfig.json` under `compilerOptions.types`. Neither is a marking setting.
