# @easter-review-desk/mark-target

The frame and live page use `src/mark-target.ts` to pick an element or a dragged area.
`src/page-marks.ts` handles input, scheduling and drafts. `src/frame-marks.ts` validates
and relays the frame messages. The extension calls the page functions directly.
`src/config.ts` checks the complete [marking configuration](../mark-drawing/AGENTS.md#marking-configuration).
The public entries are listed in `package.json`. Test pointer thresholds and body hits in
`test/mark-target.test.ts`. Keep selector resolution in `@easter-review-desk/mark-anchor`
and painting in `@easter-review-desk/mark-drawing`.

Follow [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the frame and the live page on the same implementation. Import other workspaces
through their public entries. Keep browser functions usable by the serialized HTML
fixture in `packages/mark-engine/test/html-anchor/serve.ts`. Check the package with
`bun run test` from its folder and the integration tests with `bun run test:mark-engine`
from `packages/mark-engine` as described in the root guide.
