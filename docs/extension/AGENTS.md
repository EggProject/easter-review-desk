# Review Desk extension conventions

- Write code, comments, and tests in English. A comment explains why a decision
  was made. Avoid em dashes, spaced en dashes, and double hyphens as punctuation.
- Keep pure logic and its tests together in `lib/`. Keep service worker and
  content script behavior testable with fake browser APIs, windows, and timers.
  The files in `entrypoints/` only wire the WXT and browser APIs to that logic.
- The message protocol in `lib/messages.ts` is the contract with
  `docs/prototype/src/lib/capture-bridge.ts`. Preserve its directions and
  fields when making changes.
- The `capture-failed` errors `inactive` and `busy` are shared with `docs/prototype`.
- Retain Chrome Manifest V3 and the loopback origin restrictions. The host
  permission for all sites lets Chrome capture the viewport without a toolbar
  action.
- Use `npm run open` to launch the prototype in a separate Chrome profile. The launcher test uses fake Chrome.
- Run `npm run format:check`, `npm run typecheck`, `npm run test`,
  `npm run build`, and `ls .output/chrome-mv3/manifest.json`.
