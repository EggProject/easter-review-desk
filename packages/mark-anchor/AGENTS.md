# @easter-review-desk/mark-anchor

`src/anchor.ts` produces selectors and converts between fractions of the selected element
and viewport rectangles. `src/mark-anchor.ts` resolves a saved selector against the current
document and clips its rectangle to visible ancestors. Look up the element on each redraw.
Reject ambiguous, hidden or malformed targets and exclude the drawing layer.
`test/mark-anchor.test.ts` checks these cases through the public entries in `package.json`.

Follow [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the frame and the live page on the same implementation. Import other workspaces
through their public entries. Keep browser functions usable by the serialized HTML
fixture in `packages/mark-engine/test/html-anchor/serve.ts`. Check the package with
`bun run test` from its folder and the integration tests with `bun run test:mark-engine`
from `packages/mark-engine` as described in the root guide.
