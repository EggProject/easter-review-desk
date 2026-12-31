# @easter-review-desk/i18n

This package connects the web app and extension to the [translation core](../translations/AGENTS.md).
Use `@easter-review-desk/i18n/runtime` to read the settings and create an independent translator.
Use `@easter-review-desk/i18n/react` to initialize React and keep the document language in sync.
Tests that need raw settings can import `@easter-review-desk/i18n/config.json`.
The language codes come from `@easter-review-desk/domain-schemas/domain-schemas`.
Keep the default language, cache key, namespaces and checks in `config.json`.
Both languages ship with the application. Changing language needs no catalogue request.
Keep content supplied by the user or an agent intact.

GitHub Actions runs [CI](../../AGENTS.md#installation-and-ci). Only run a local check when needed to diagnose a specific problem.

## Add a message

1. Choose `common` for text shared by both clients, `web` for the web app or `extension` for the extension.
2. Give the complete message a single key. Put the Hungarian and English values at the same path under [the bundled catalogues](../translation-catalogues/src/locales) in `hu` and `en`. Match their named placeholders. Use `count` with the plural forms when the wording depends on a number.
3. Call `t` with a literal key. Provide values as interpolation arguments. Map server codes to keys in [the server translator](../translations/src/server.ts) using the complete contract type.
4. Regenerate the catalogue types with `bunx i18next-cli types` from this folder. Check the typecheck, lint and test results in GitHub Actions. Verify the affected screens in real Chrome in both languages and after a live switch.

## Add a language

1. Extend the contract's `Language` schema and its tests. The preferences field is derived from it.
2. Create all namespaces under a new `../translation-catalogues/src/locales/<code>` directory and translate every key. Use the language's plural forms and its own name in the language picker.
3. Register the bundled resources, the video player locale and any necessary formatting rules. Keep the existing default unless the product decision changes.
4. Regenerate the types and verify the package checks in GitHub Actions. Extend the language matrix in the browser tests and check the first paint, a live switch, persistence and the connected extension.

## Check translations

For a targeted diagnosis, choose the relevant command from `bunx i18next-cli lint`, `bunx i18next-cli status`, `bunx i18next-cli status --unused`,
`bunx i18next-cli extract --ci --dry-run` and `bunx i18next-cli types --ci` from this folder.
Extraction and the literal checks cover both clients, desk navigation and review state.
Keep the extraction namespace explicit in helpers that receive a translator argument.

Use `config.json` for justified technical exceptions. The ESLint patterns under
`literalGate.words` must not match any single word of any translation. The CLI
reads the names of non-text component attributes from `literalGate.attributes`.
Keep user-visible strings and accessibility labels under both checks. The catalogue
tests check the two languages, including each key listed in `identicalValues`.
