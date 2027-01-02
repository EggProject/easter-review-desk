# @easter-review-desk/ui-app-header

The shared Desk application header of the web application and the Chrome
extension. It keeps the original header: the sidebar trigger, its vertical
separator, the screen breadcrumb, the caller's action area and the shared
account dialog. The package reads no application state, carries no
translations and starts no operation; every action is reported as a typed
event.

## Public entry

`@easter-review-desk/ui-app-header/app-header` exports:

- `AppHeader`, a component with props `screen`, `labels` and `account`, and an
  `actions` slot rendered between the breadcrumb and the account dialog. The
  `account` prop is the complete `AccountProps` of
  `@easter-review-desk/ui-account/account`; the header renders the real shared
  `Account` and forwards its events.
- `AppHeaderScreen`: the screen union, matching the review-state screen shape:
  `{ name: "inbox" }`, `{ name: "review", reviewId, title? }`,
  `{ name: "decisions" }` and `{ name: "submissions" }`. The parent resolves
  the optional review title; without it the review breadcrumb shows
  `reviewId`.
- `AppHeaderLabels`: `{ toggleSidebar, toggleSidebarLabel, breadcrumb, inbox,
  decisions, submissions }`. `toggleSidebar` is the sidebar trigger's
  accessible name and `toggleSidebarLabel` its visually hidden label.
  `breadcrumb` names the breadcrumb navigation; the other three are the screen
  names.
- `AppHeaderEvents`: `RequestedOpenInbox` from the review breadcrumb link,
  `ChangedAccountOpen` with the new open state, and the forwarded account
  events `RequestedKeyCreation`, `RequestedKeyRevocation` and
  `RequestedSignOut`.
- `AppHeaderProps`: the props schema and type.

On the inbox, decisions and submissions screens the breadcrumb has one
current page with the matching translated name. On a review screen it has an
inbox link, the separator and a current page with the review title or id. The
inbox link is a native `button` with `data-slot="breadcrumb-link"`, matching
the original react-router link button, and reports `RequestedOpenInbox`.

The sidebar trigger is the shared `SidebarTrigger`, which sends its toggle to
the nearest `SidebarProvider`. Mount `AppHeader` inside the provider's `view`
closure, as the original shell did: `SidebarProvider(h, { props, onEmit, view:
(sidebar) => sidebar.wrapper(h.div).children(AppHeader(h, { ... })) })`. The
shared provider owns the sidebar state and the Ctrl+B or Meta+B shortcut.

## Markup and styles

The header is a `header` with the `.review-desk-app-header` class. Its parts
keep the original elements and data slots: the shared sidebar trigger, the
vertical `separator` with the `.review-desk-app-header-separator` class and
the breadcrumb `nav`, list, item, current page and separator from
`@easter-review-desk/ui-breadcrumb/breadcrumb`, then the caller's actions and
the `Account` dialog with its `dialog-trigger`. The review inbox link has the
`.review-desk-app-header-inbox-link` class and keeps its `data-slot` so the
theme's breadcrumb focus ring applies.

`@easter-review-desk/ui-app-header/app-header.css` holds the styles. The
integrator loads it after the active theme and after the shared control
styles; TypeScript sources never import CSS. Selectors stay within this
package's `.review-desk-app-header*` classes and their own data attributes,
use the active theme's variables and add no fixed colours or global
selectors. The header is 3.5rem tall with its centre-aligned vertical
separator and its compact native inbox link; the shared sidebar and account
styles keep their narrow-layout behaviour.

## Usage

```ts
SidebarProvider(h, {
  props: { isMobile: model.isMobile, open: model.sidebarOpen },
  onEmit: {
    ChangedOpen: ({ open }) => Message.ChangedSidebarOpen({ open }),
    ChangedMobileOpen: ({ open }) => Message.ChangedMobileOpen({ open })
  },
  view: (sidebar) =>
    sidebar.wrapper(h.div).children(
      AppHeader(h, {
        props: {
          screen: model.screen,
          labels: {
            toggleSidebar: t("navigation.toggleSidebar"),
            toggleSidebarLabel: t("ui.toggleSidebar"),
            breadcrumb: t("navigation.breadcrumb"),
            inbox: t("navigation.inbox"),
            decisions: t("navigation.decisions"),
            submissions: t("navigation.submissions")
          },
          account: {
            labels: accountLabels,
            keys: model.keys,
            created: model.created,
            failed: model.failed,
            pending: model.pending
          }
        },
        slots: {
          actions: h.button
            .attr("type", "button")
            .on("click", Message.OpenSearch())
            .children(t("navigation.search"))
        },
        onEmit: {
          RequestedOpenInbox: () => Message.OpenInbox(),
          ChangedAccountOpen: ({ open }) =>
            Message.ChangedAccountOpen({ open }),
          RequestedKeyCreation: ({ name }) =>
            Message.RequestedKeyCreation({ name }),
          RequestedKeyRevocation: ({ keyId }) =>
            Message.RequestedKeyRevocation({ keyId }),
          RequestedSignOut: () => Message.RequestedSignOut()
        }
      }),
      content
    )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real header inside a
`SidebarProvider` parent harness. They cover the trigger labels, icon,
sidebar toggle and focus; the separator; the breadcrumb for every screen, the
review title and id fallback, the inbox link and its event; the action slot
between breadcrumb and account; the shared account dialog and every forwarded
account event; and translated screen names. Run the focused test from this
package with `mise exec -- bun run test`.
