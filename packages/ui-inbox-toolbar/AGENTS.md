# @easter-review-desk/ui-inbox-toolbar

The filter toolbar of the inbox in Effect UI. It reproduces the search field,
the waiting-state, grouping and sort toggles, the review kind menu and the
removable issue and session filter chips of the original inbox toolbar. The
package has no translations, no network access, no Chrome dependency and no
runtime. The caller owns the filter state, supplies every label and applies
every reported change. Opening the kind menu or using the toolbar starts no
request.

## Files

- `src/inbox-toolbar.ts` is the public entry: the filter model, label, popup,
  props and event schemas and the `InboxToolbar` component.
- `src/inbox-toolbar.css` holds the scoped styles.
- `test/inbox-toolbar.test.ts` mounts the real toolbar in a parent harness
  that owns the filter and checks the DOM, the controls, the keyboard, the
  focus requests and the typed events.

## Public entry

`@easter-review-desk/ui-inbox-toolbar/inbox-toolbar` exports:

- `InboxFilter`: `{ query, kinds, issueKey?, sessionId?, scope, groupBy,
  order }`, the filter model shared with the review state filter rules. The
  query is a string, the kinds are the selected review kinds, `issueKey` and
  `sessionId` are absent while no such filter is active, `scope` is
  `"waiting-user"`, `"waiting-agent"` or `"all"`, `groupBy` is `"issue"`,
  `"session"`, `"kind"` or `"none"`, and `order` is `"oldest"` or `"newest"`.
- `InboxFilterKind`, `InboxFilterScope`, `InboxFilterGroupBy` and
  `InboxFilterOrder`, the literal schemas and types of those fields. The kind
  order is the original menu order: `before-after`, `spec-vs-result`,
  `reference-vs-ours`, `single`, `variants`, `text`, `video`, `batch`, `html`.
- `InboxToolbarKindLabels`, the localized label of every review kind;
  `InboxToolbarStatusLabels`, the waiting-state labels `user` and `agent`;
  and `InboxToolbarLabels`, every fixed label and accessible name:
  `search`, `placeholder`, `waitingFor`, `status`, `all`, `group`, `issue`,
  `session`, `kind`, `none`, `sort`, `oldest`, `newest`, `clearIssue`,
  `clearSession` and `kinds`.
- `InboxToolbarPopup`: optional `sideOffset` and `alignOffset` pixel values
  from the caller's configuration, forwarded to the shared `DropdownMenu`.
- `InboxToolbarProps`: `filter`, `labels`, optional `popup` and optional
  `searchFocusRequest`. The parent increments `searchFocusRequest` to move
  focus to the search field, for example after resetting the filter.
- `InboxToolbarEvents`, a tagged enum of:
  - `ChangedQuery({ query })` on every edit of the search field.
  - `ChangedKinds({ kinds })` when a kind is checked or unchecked in the kind
    menu.
  - `ChangedScope({ scope })`, `ChangedGroupBy({ groupBy })` and
    `ChangedOrder({ order })` when a toggle changes.
  - `ClearedIssueFilter()` and `ClearedSessionFilter()` when a chip's clear
    button is pressed. The component focuses the search field after the
    clear; the parent removes the matching key from the filter.
- `InboxToolbar`, the schema-backed component. It holds only whether the kind
  menu is open; the filter stays in the caller.

## Behaviour

The search field is a shared `FieldGroup` and `Field` with a visually hidden
label pointing at the input group's search input, the inline search addon
icon and a controlled `type="search"` input. Its value is `filter.query`;
every edit reports `ChangedQuery`.

The waiting-state toggle group, named by `labels.waitingFor`, offers the
three scopes with the two status labels and `all`; the grouping toggle group,
named by `labels.group`, offers issue, session, kind and no grouping; both
use the outline small joined variant. The sort toggle group, named by
`labels.sort`, offers oldest and newest with the outline variant. Every
group is single-choice; pressing the already pressed item is ignored and
reports nothing.

The kind menu uses the shared `DropdownMenu` with the outline button trigger
labelled `labels.kind`. Its checkbox items are the nine kinds in the original
order with their local labels and checked state from `filter.kinds`. Picking
a kind reports the new kind list and keeps the menu open, as a checkbox menu
does. Opening and closing change only the menu's open state.

The issue and session filter chips appear only when the matching filter key
is set. Each outline badge shows the key and carries a ghost `icon-xs` close
button with the Lucide close icon marked `data-icon="inline-end"` and its
accessible name from `labels.clearIssue` or `labels.clearSession`. Pressing
the close button reports the clear event and focuses the search field. A
change of `searchFocusRequest` focuses the search field without emitting an
event.

## Styles

`@easter-review-desk/ui-inbox-toolbar/inbox-toolbar.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared badge, button, dropdown menu, field, input group
and toggle group packages; TypeScript sources never import CSS. Selectors
stay within the package's `.review-desk-inbox-toolbar-*` classes. The rules
reproduce the original column and wrapping rows with their gaps, the visually
hidden search label, the search and close icon sizes, the content-sized
filter badge and the 24 px ghost close button with its muted hover and dark
hover. No literal colour and no global selector is added.

## Usage

```ts
InboxToolbar(h, {
  props: {
    filter: model.filter,
    labels: {
      search: t("navigation.list.search"),
      placeholder: t("navigation.list.placeholder"),
      waitingFor: t("navigation.list.waitingFor"),
      status: {
        user: t("navigation.status.user"),
        agent: t("navigation.status.agent")
      },
      all: t("navigation.all"),
      group: t("navigation.list.group"),
      issue: t("navigation.issue"),
      session: t("navigation.session"),
      kind: t("navigation.list.kind"),
      none: t("navigation.list.none"),
      sort: t("navigation.list.sort"),
      oldest: t("navigation.list.oldest"),
      newest: t("navigation.list.newest"),
      clearIssue: t("navigation.list.clearIssue"),
      clearSession: t("navigation.list.clearSession"),
      kinds: {
        "before-after": kindLabel("before-after", t),
        "spec-vs-result": kindLabel("spec-vs-result", t),
        "reference-vs-ours": kindLabel("reference-vs-ours", t),
        single: kindLabel("single", t),
        variants: kindLabel("variants", t),
        text: kindLabel("text", t),
        video: kindLabel("video", t),
        batch: kindLabel("batch", t),
        html: kindLabel("html", t)
      }
    },
    popup: config.popup,
    searchFocusRequest: model.searchFocusRequest
  },
  onEmit: {
    ChangedQuery: ({ query }) => Message.ChangedQuery({ query }),
    ChangedKinds: ({ kinds }) => Message.ChangedKinds({ kinds }),
    ChangedScope: ({ scope }) => Message.ChangedScope({ scope }),
    ChangedGroupBy: ({ groupBy }) => Message.ChangedGroupBy({ groupBy }),
    ChangedOrder: ({ order }) => Message.ChangedOrder({ order }),
    ClearedIssueFilter: () => Message.ClearedIssueFilter(),
    ClearedSessionFilter: () => Message.ClearedSessionFilter()
  }
})
```

The parent merges each event into its filter and passes the updated filter
back. After resetting the filter it increments `searchFocusRequest` to return
focus to the search field, matching the original clear-filters behavior.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real toolbar inside a parent
harness. They cover the initial labels and pressed states, every toggle and
its event, keyboard focus movement, ignored repeated presses, controlled
search typing, the kind menu with checked items, keyboard picking, keeping
the menu open and Escape, both filter chips with their clear buttons and
focus return, and the external search focus request. Run the focused test
from this package with `mise exec -- bun run test`.
