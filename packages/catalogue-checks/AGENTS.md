# @easter-review-desk/catalogue-checks

This package compares translation keys, values and named placeholders.
Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).

Import `catalogue` and `compareCatalogues` from `@easter-review-desk/catalogue-checks/catalogue-checks`.
Use `catalogue` to validate nested messages and collect their fully qualified keys.
Pass the original messages, translations and permitted identical keys to `compareCatalogues`.
Keep those exceptions and their reasons in [the language settings](../i18n/config.json).
The checks report the offending key.

Run `bun run test` here for malformed catalogues and placeholders.
The [integration tests](../i18n/test/catalogue.test.ts) exercise both bundled languages.
