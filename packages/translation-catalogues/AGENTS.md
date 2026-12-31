# @easter-review-desk/translation-catalogues

Keep the bundled Hungarian and English messages and their generated types in this package.
Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).

Import `translationCatalogues` from `@easter-review-desk/translation-catalogues/translation-catalogues`.
Pass the namespaces from [the language settings](../i18n/config.json).
Each call checks that every language has exactly those namespaces and returns an independent copy.
Browser tests can import the six JSON files through the public paths in `package.json`.

Change corresponding messages in both trees under `src/locales`. Keep their keys and named placeholders aligned.
Follow the [message guide](../i18n/AGENTS.md#add-a-message) to regenerate types.
Run `bun run test` here to check the public entry, namespace failures and isolation.
