# @easter-review-desk/ui-theme-switcher

The shared mode and language controls of the Review Desk sidebar. The package
keeps the original light, dark and system mode choices, the language selector
with Hungarian followed by English in their own names, the active states and
the disabled state while saving. Every label and the current mode and
language come from the caller; saving and persistence stay with the parent.
The package contains no theme picker, no browser storage and no translator.

## Public entry

`@easter-review-desk/ui-theme-switcher/theme-switcher` exports:

- `ThemeSwitcherProps`: `{ mode, language, saving, labels }`.
  - `mode` is a `ThemeSwitcherMode`: `"light"`, `"dark"` or `"system"`.
  - `language` is the domain `Language`.
  - `saving` disables both controls while the parent saves.
  - `labels` is `ThemeSwitcherLabels`: `mode`, `light`, `dark`, `system`,
    `language` and `languageNames` (`hu` and `en`, each the language's own
    name).
- `ThemeSwitcherEvents`: `RequestedModeChange({ mode })` when another mode is
  chosen and `RequestedLanguageChange({ language })` when another language is
  chosen. Choosing the active option again emits nothing.
- `ThemeSwitcher`, an `Html.component` built on the shared
  `@easter-review-desk/ui-field`, `@easter-review-desk/ui-select` and
  `@easter-review-desk/ui-toggle-group` packages. It owns only whether the
  language popup is open. Mode labels name the toggle group; the dot/select
  trigger is labelled by the language field label and shows the active
  language's own name. The options are always `Language.literals` in order
  (`hu`, `en`, shown as `Magyar`, `English`). The select uses the shared
  package's default bottom placement, centered alignment, four-pixel offset
  and trigger-aligned item position, matching the original configuration.
  The toggle group is single-choice; deselecting the active item emits no
  event. The select emits open and close requests through its own state and
  only reports a changed language.
- `ThemeSwitcherMode`, `ThemeSwitcherLanguageNames` and
  `ThemeSwitcherLabels` schemas and types.

## Styles

`@easter-review-desk/ui-theme-switcher/theme-switcher.css` holds the package
styles. The integrator loads the active theme, the shared field, select and
toggle-group stylesheets and this stylesheet after them; no TypeScript file
imports CSS. The rules keep the original three-unit gap between the two fields
and stretch the language trigger to the field width. They select only this
package's `.review-desk-theme-switcher*` classes and the original `field-group`
data slot, with no fixed colour or global selector.

## Usage

```ts
ThemeSwitcher(h, {
  props: {
    mode,
    language,
    saving,
    labels: {
      mode: translate("mode"),
      light: translate("modes.light"),
      dark: translate("modes.dark"),
      system: translate("modes.system"),
      language: translate("language"),
      languageNames: applicationLabels.languageNames
    }
  },
  onEmit: {
    RequestedModeChange: ({ mode }) => Message.RequestedModeChange({ mode }),
    RequestedLanguageChange: ({ language }) =>
      Message.RequestedLanguageChange({ language })
  }
})
```

The parent passes the confirmed preference back as props after each save and
keeps the previous value while a save fails.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real component
inside a controlled harness. They cover the Hungarian and English labels, mode
order and active state, language order and own names, active language
indicator, ignoring a repeated selection, typed events, disabled controls
while saving and updated labels. Run the focused test from this package with
`mise exec -- bun run test`.
