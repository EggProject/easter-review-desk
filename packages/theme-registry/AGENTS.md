# Theme registry

The released web client, extension and server share the validated theme list
in `config.json`. Its only entry is EggProject, in light and dark modes.
`src/theme-registry.ts` exposes the decoded registry and membership check.
`src/config.ts` validates the identifiers, stylesheet paths and storage keys.
`src/vite` writes imports for a single build. `src/check` scans application
and package sources for colours outside the approved palette.

Keep test registrations local to the build that uses them. Check the registry
through its public entry in `test`, including obsolete and malformed values.

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Run a focused test from this package
with `mise exec -- bunx vitest run test/theme-registry.test.ts`.

## Configuration

Edit [the registry](config.json). The loader rejects extra fields, duplicate
identifiers and paths, and an unregistered default. Consumers read
`@easter-review-desk/theme-registry/theme-registry` for validated values.

| Key | Default | Meaning and allowed values |
| --- | --- | --- |
| default | eggproject | The id of the theme used when no valid theme is stored. It must be a registered id. |
| storageKey | review-desk-theme | The `localStorage` key that holds the chosen theme id. Lowercase letters and digits in hyphen-separated words. |
| modeStorageKey | review-desk-mode | A distinct key with the same naming rules as storageKey. It holds light, dark or system. |
| preferenceRevisionKey | review-desk-preference-revision | A distinct key with the same naming rules. It holds counters for account changes and confirmed theme, mode and language edits in the web app. Older entries start with a language counter of zero. |
| themes | EggProject | The nonempty registry, in import order. Each entry has exactly the four fields below. |
| themes[].id | eggproject | The value of the `data-theme` attribute. Lowercase letters and digits in hyphen-separated words, starting with a letter, unique. |
| themes[].label | EggProject | The registered name. Nonempty text without leading or trailing spaces. |
| themes[].modes | [light, dark] | Every theme must support light and dark, once each in either order. |
| themes[].file | src/themes/eggproject/mapping.css | The theme's style sheet, relative to theme-styles, under `src/themes/`, ending in `.css`. Unique. |
| literalGate.exceptions | One white image strip | The only permitted literal, with a repository-relative `path`, the exact `literal` and a nonempty `reason`. |
