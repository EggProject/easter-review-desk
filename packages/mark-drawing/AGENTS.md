# @easter-review-desk/mark-drawing

`src/mark-drawing.ts` draws outlines and numbered badges in one shadow root.
`src/presented.ts` waits for the page to be painted before capture.
`src/palette.ts` supplies both the page script and the theme. `src/config.ts` checks
geometry, including the tolerance used by `src/width.ts`. Keep one set of colours
and CSS pixel measurements in `config.json`. Exercise the public drawing entry from
`package.json` in `test/mark-drawing.test.ts`.

Follow [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the frame and the live page on the same implementation. Import other workspaces
through their public entries. Keep browser functions usable by the serialized HTML
fixture in `packages/mark-engine/test/html-anchor/serve.ts`. Check the package with
`bun run test` from its folder and the integration tests with `bun run test:mark-engine`
from `packages/mark-engine` as described in the root guide.

## Marking configuration

Edit `packages/mark-drawing/config.json`, then check the affected jobs in GitHub Actions.
For a local reproduction, rebuild the extension
and restart the server and fixture services to refresh their browser scripts. The server bundles
the frame bootstrap at startup. The HTML anchor service serializes the same validated values
with the functions it inserts into the test frame.

`packages/mark-target/src/config.ts` validates the static import once per module load and freezes the result, including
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
