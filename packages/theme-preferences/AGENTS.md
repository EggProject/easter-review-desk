# Theme preferences

The clients use `src/theme-preferences.ts` to apply cached and server
choices, follow the system and roll back failed writes. `src/runtime`
supplies selection to startup and to the running clients. The web
adapter in `src/lib` coordinates requests, language and cross-tab changes.
`src/components` provides React context and `src/hooks` holds the mobile
query. Each client owns its storage adapter and notifications.

Keep DOM updates synchronous. Read the registry and preference contract
through public imports. Test denied storage, stale responses, system
changes and account changes in `test`.

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Run a focused test from this package
with `mise exec -- bunx vitest run test/theme-preferences.test.ts`.

Use `createThemePreference(initialMode, target)` from
`@easter-review-desk/theme-preferences/theme-preferences` with target
`web` or `extension`. Call `apply` with decoded preferences or `undefined`.
Only system mode follows device changes. Clear storage on identity changes
and dispose listeners at teardown. The web application connects its
configured mode and its error notification to the provider.
