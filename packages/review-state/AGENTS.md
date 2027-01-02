# @easter-review-desk/review-state

Build the current review state from a server snapshot and apply live events and local decisions.
The web application and its browser fixtures supply the initial screen, feedback and leave dialog.
The navigation package reads this state to open the current review or an archived decision.

## Public entry

Use `@easter-review-desk/review-state/review-state` for `deskStateFromSnapshot`, `reduceDesk`,
the state types, `AppProviders`, `useDesk` and `useLeaveGuard`. The package manifest lists the
other supported imports. Import the public mark-colors.css sheet in the web entry so Tailwind
includes the class names defined by the mark palette.
Use `components/review/marks/mark-actions` for the actions of the nearest review.
Pass the client's notification service to `reportMarkError` from `components/review/marks/mark-error`.
The client displays the notification and supplies the current language.
Pass that same feedback service to `useImageMarks`. Use the image entries for saving,
editing and deleting marks and for merging server refreshes with pending local saves.
Pass the configured starting width to `useBatchFrames`. The current editor draft pins
its frame until the edit ends.

## Responsibilities

- Keep the reducer and snapshot conversion in `src/lib` independent of rendering. Replayed decisions
  must leave the state unchanged. A new snapshot keeps the current screen.
- Keep the stream, cross-tab coordination and server writes in `src/lib/remote`.
- React providers and hooks coordinate state. The web application owns the controls and messages.
- Decode clock, message, video timing, mark, time, image, thumbnail, shortcut, HTML width and drag test precision settings
  from `config.json` in `src/config.ts`. Check both the decoder
  and the web build when the settings change. The web build imports the decoder before bundling.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Run `mise exec -- bun run test` from this package. The public entry tests are in
`test/review-state.test.ts`. Exercise reconnection, leaving a draft and applying decisions in
the built web application in Chrome. The app-routes browser suite covers these interactions.
