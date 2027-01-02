# @easter-review-desk/ui-nav-main

The shared primary navigation and issue navigation of the Review Desk
sidebar. The package composes the shared `@easter-review-desk/ui-sidebar`
parts and keeps the original work group, issue group, Lucide icons, labels,
active states, badges, tooltips and issue truncation. Every label, active
flag and badge text comes from the caller; the package holds no translations,
no desk state and no browser dependency.

## Public entry

`@easter-review-desk/ui-nav-main/nav-main` exports:

- `NavMain`, an `Html.component` that draws the work group with the shared
  `SidebarGroup`, `SidebarGroupLabel`, `SidebarGroupContent`, `SidebarMenu`,
  `SidebarMenuItem`, `SidebarMenuButton` and `SidebarMenuBadge`. Its props are
  `NavMainProps`: `labels` (`work`, `inbox`, `decisions`, `submissions`) and
  one `NavMainItemState` (`active` and optional `badge`) for each of `inbox`,
  `decisions` and `submissions`. Each button carries the original Lucide 1.96.0
  inbox, circle-check-big (the `check-circle` alias) or send outline icon, the
  label span with class `review-desk-nav-label`, the caller's label as the
  tooltip and the active flag as `data-active`. The inbox button's badge is
  rendered whenever `inbox.badge` is given; the other badges follow the same
  rule. The category label is `labels.work`. Clicking an item emits
  `NavMainEvents.RequestedScreen({ screen })` with `"inbox"`, `"decisions"`
  or `"submissions"`; the caller decides the active screen, including the
  original inbox-and-review active state.
- `NavIssues`, an `Html.component` for the issue group. Its props are
  `NavIssuesProps`: `labels.issues` and an `issues` array of `NavIssue`
  values `{ key, label, active, badge? }`. It keeps the original group label,
  the icon-collapse hide rule through the `review-desk-nav-issues` class, the
  truncating label spans and the right padding for the badge. Each item emits
  `NavIssuesEvents.RequestedIssue({ key })` when pressed. The caller builds
  the visible label (issue key and title) and the localized badge text, and
  owns the inbox filter and screen change.
- The schemas and types `NavMainLabels`, `NavMainItemState`, `NavMainProps`,
  `NavMainScreen`, `NavMainEvents`, `NavIssuesLabels`, `NavIssue`,
  `NavIssuesProps` and `NavIssuesEvents`.

Both components read the nearest `SidebarProvider` through the shared menu
button. They render no global layout and open no tooltip while the sidebar is
expanded; the shared menu button disables the tooltip in that state and in the
mobile view.

## Styles

`@easter-review-desk/ui-nav-main/nav-main.css` holds the shared styles. The
integrator loads the active theme, the shared sidebar stylesheet and this
stylesheet after them; no TypeScript file imports CSS. The rules keep the
label ellipsis, hide the issue group while the sidebar is collapsed to icons
and restore the issue button's end padding with the original badge space. They
use only this package's `.review-desk-nav-*` classes and the sidebar state
data attributes, with no fixed colours or global selectors.

## Usage

```ts
NavMain(h, {
  props: {
    labels: {
      work: translate("navigation.work"),
      inbox: translate("navigation.inbox"),
      decisions: translate("navigation.decisions"),
      submissions: translate("navigation.submissions")
    },
    inbox: {
      active: screen === "inbox" || screen === "review",
      badge: formatNumber(waitingCount)
    },
    decisions: { active: screen === "decisions" },
    submissions: {
      active: screen === "submissions",
      ...(unassigned > 0
        ? { badge: formatNumber(unassigned) }
        : {})
    }
  },
  onEmit: {
    RequestedScreen: ({ screen }) => Message.RequestedScreen({ screen })
  }
})

NavIssues(h, {
  props: {
    labels: { issues: translate("navigation.issues") },
    issues: issues.map((issue) => ({
      key: issue.key,
      label: issue.title ? `${issue.key} ${issue.title}` : issue.key,
      active: filterIssueKey === issue.key,
      ...(waiting > 0 ? { badge: formatNumber(waiting) } : {})
    }))
  },
  onEmit: {
    RequestedIssue: ({ key }) => Message.RequestedIssue({ key })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real components
inside a `SidebarProvider` harness. They cover the group markup, icons,
labels, active states, badges, collapsed tooltip text, updates in Hungarian
and English, typed screen and issue events and an empty issue list. Run the
focused test from this package with `mise exec -- bun run test`.
