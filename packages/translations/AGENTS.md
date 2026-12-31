# @easter-review-desk/translations

This package initializes independent i18next instances with the bundled catalogues.
It works without React, a document or a translation server.
Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).

- `@easter-review-desk/translations/config` validates [the language settings](../i18n/config.json).
- `@easter-review-desk/translations/translations` exposes `createTranslations` and the translation types.
  Supply the decoded settings. Pass an initial language or a fresh instance with plugins when needed.
  `src/runtime.ts` builds the i18next options.
- `@easter-review-desk/translations/labels` selects application labels and extension titles.
- `@easter-review-desk/translations/server` maps typed failures to messages. Never display raw server text.

Keep React and document updates in [the client adapter](../i18n/src/react.ts).
Run `bun run test` here to check language switching, interpolation and instance isolation.
