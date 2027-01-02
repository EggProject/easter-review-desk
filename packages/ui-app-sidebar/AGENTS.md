# @easter-review-desk/ui-app-sidebar

The shared Desk sidebar view. It composes the shared sidebar frame, the logo,
the mode and language controls, the work and issue navigation, the help
button and the notification request into the original icon-collapsible
sidebar. Every label, image address, navigation entry, preference and
notification visibility comes from the caller; every action leaves as a typed
event. The package holds no desk state, no translator and no browser
dependency.

## Public entry

`@easter-review-desk/ui-app-sidebar/app-sidebar` exports:

- `AppSidebarProps`:
  - `images`: the `AppSidebarImages` `{ logo, inverseLogo, mark }` addresses
    passed to `@easter-review-desk/ui-review-desk-logo`.
  - `labels`: `AppSidebarLabels` with `brand` (the accessible name of the
    logo), `sessions` (the text runs of the localized session summary), `keys` (the
    help button), `toggleSidebar` (the rail's accessible name and title),
    `sidebar` and `mobileSidebar` (the mobile sheet title and description).
  - `navigation`: `NavMainProps` of `@easter-review-desk/ui-nav-main`.
  - `issues`: `NavIssuesProps` of `@easter-review-desk/ui-nav-main`.
  - `themeSwitcher`: `ThemeSwitcherProps` of
    `@easter-review-desk/ui-theme-switcher`.
  - `notifications`: `EnableNotificationsProps` of
    `@easter-review-desk/ui-enable-notifications`.
- `AppSidebarEvents`: `RequestedScreen` and `RequestedIssue` forwarded from
  the navigation, `RequestedModeChange` and `RequestedLanguageChange`
  forwarded from the theme switcher, `RequestedPermission` from the
  notification button and `RequestedHelp` from the help button.
- `AppSidebar`, an `Html.component` that renders the shared `Sidebar` with
  `collapsible="icon"`. Its header holds the `role="img"` brand container with
  the wordmark and mark logos and the sessions line; its content holds
  `NavMain` and `NavIssues`; its footer holds `ThemeSwitcher`, the ghost help
  button and `EnableNotifications`; its rail uses the translated toggle label.
  It reads the nearest `SidebarProvider` through the shared sidebar parts, as
  the original sidebar does inside the application shell.
- `AppSidebarImages`, `AppSidebarLabels`, `AppSidebarProps` and
  `AppSidebarEvents` schemas and types.

## Styles

`@easter-review-desk/ui-app-sidebar/app-sidebar.css` holds the package styles.
The integrator loads the active theme, the shared logo, sidebar, button,
field, select, toggle-group, nav-main and enable-notifications stylesheets and
this stylesheet after them; no TypeScript file imports CSS. The rules keep the
original brand alignment, wordmark and mark sizes and collapsed visibility,
hide the sessions line, footer and issue group while the sidebar is collapsed
to icons, and give the help button the original transparent ghost look with
its muted hover in light and dark mode. Selectors stay within this package's
`.review-desk-app-sidebar*` classes and the sidebar's collapse attribute, with
no fixed colours or global selectors.

## Usage

```ts
AppSidebar(h, {
  props: {
    images: logoImages,
    labels: {
      brand: translate("brand", { ns: "common" }),
      sessions: sessionSummaryParts(sessionCount),
      keys: translate("navigation.keys.title"),
      toggleSidebar: translate("navigation.toggleSidebar"),
      sidebar: translate("ui.sidebar"),
      mobileSidebar: translate("ui.mobileSidebar")
    },
    navigation: navigationProps,
    issues: issueProps,
    themeSwitcher: themeSwitcherProps,
    notifications: {
      visible: notificationsVisible,
      label: translate("navigation.notifications.enable")
    }
  },
  onEmit: {
    RequestedScreen: ({ screen }) => Message.RequestedScreen({ screen }),
    RequestedIssue: ({ key }) => Message.RequestedIssue({ key }),
    RequestedModeChange: ({ mode }) =>
      Message.RequestedModeChange({ mode }),
    RequestedLanguageChange: ({ language }) =>
      Message.RequestedLanguageChange({ language }),
    RequestedPermission: () => Message.RequestedPermission(),
    RequestedHelp: () => Message.RequestedHelp()
  }
})
```

Mount it under the shared `SidebarProvider`, as the application shell does.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real component
inside a `SidebarProvider` harness. They cover the sidebar frame, brand logo
sources and accessibility, sessions line, navigation and issue labels and
badges, theme controls, ghost help button, notification button and rail; all
six typed events; Hungarian and English label updates; and the hidden
notification state. Run the focused test from this package with
`mise exec -- bun run test`.
