# @easter-review-desk/ui-inbox-list

The inbox review list in Effect UI. It reproduces the original React inbox
list: the filter toolbar, the grouped rows with their thumbnails or kind icon,
title, question and state badges, the starting and filtered empty states with
the clear-filters action, and the keyboard hint footer. It composes the public
`@easter-review-desk/ui-inbox-badges/inbox-badges` and
`@easter-review-desk/ui-inbox-toolbar/inbox-toolbar` entries with the shared
button, empty state, item, keyboard hint and scroll area packages. The package
has no translations, no network access, no Chrome dependency and no runtime.
The caller owns the filter and the grouped rows, supplies every localized
label, and applies every reported event.

## Files

- `src/inbox-list.ts` is the public entry: the row, group, label, props and
  event schemas and the `InboxList` component.
- `src/inbox-list.css` holds the scoped styles.
- `test/inbox-list.test.ts` mounts the real list inside a parent harness that
  owns the filter and the row focus request, and checks the rendered DOM, the
  composed toolbar, the empty states, the row events, the focus and scroll
  commands and the typed events.

## Public entry

`@easter-review-desk/ui-inbox-list/inbox-list` exports:

- `InboxListReview`: `{ review, badges }`. `review` is the domain `Review`;
  `badges` is its `InboxBadgesLabels`, prepared by the caller from the review,
  the current time and the active language.
- `InboxListGroup`: `{ key, label, count, reviews }`. `key` identifies the
  group, `label` is the already localized group heading and an empty label
  hides the heading, `count` is the formatted review count, and `reviews` are
  the rows of the group.
- `InboxListLabels`: `inbox`, `empty`, `noMatch`, `clearFilters`, `next`,
  `previous`, `open`, `enter` and `toolbar` (`InboxToolbarLabels`), every
  localized text and accessible name of the list and its toolbar.
- `InboxListProps`: `groups`, `filter`, `labels`, optional `selectedId`,
  optional `popup` (`InboxToolbarPopup`) and optional `rowFocusRequest`.
- `InboxListEvents`, a tagged enum of:
  - `ChangedQuery({ query })`, `ChangedKinds({ kinds })`,
    `ChangedScope({ scope })`, `ChangedGroupBy({ groupBy })` and
    `ChangedOrder({ order })`, forwarded from the toolbar.
  - `ClearedIssueFilter()` and `ClearedSessionFilter()`, forwarded when a
    toolbar chip's close button is pressed.
  - `RequestedClearFilters()` when the empty state's clear-filters button is
    pressed. The list focuses the search field through the toolbar at the same
    time; the parent resets the filter and passes it back.
  - `FocusedRow({ reviewId })`, `SelectedRow({ reviewId })` and
    `RequestedOpenReview({ reviewId })` for row focus, click and double click,
    Enter or Space on a row.
- `InboxList`, the schema-backed component. Its only model state is the search
  focus request counter set by the clear-filters button. It declares
  `restore: false`, so its transient focus state and props are not saved in
  history and a restored entry cannot replay a stale row focus or scroll.

## Behaviour

The root is a `section` named by `labels.inbox`. It renders the public
`InboxToolbar` with the caller's filter, toolbar labels, optional popup and the
current search focus request, and forwards its events. The scroll area holds
the empty state when there are no groups, otherwise each group in order: an
optional `h2` with the group label and count, and an `ItemGroup` with role
`group` holding the rows. The footer shows the J, Down, K and Up key hints with
the next and previous labels, and the Enter hint with the open label; the
Enter glyph is hidden from assistive technology and its accessible text is
`labels.enter`.

The empty state shows `labels.empty` when the filter is still the starting
filter of the inbox: scope `waiting-user`, empty query, no kinds, no issue and
no session filter. Any other empty result shows `labels.noMatch` with the
outline clear-filters button. Pressing it reports `RequestedClearFilters` and
increments the search focus request so the toolbar focuses its search field
once the parent resets the filter.

Each row is a shared `Item` with size `sm`, variant `muted` while selected and
`default` otherwise, `id` `inbox-row-<reviewId>`, role `button`, `tabindex="0"`
and `aria-current="true"` while selected. Its media shows the list thumbnails
from `reviewThumbs(review, config.thumbnails.list)` as empty-alt images when
the review has shots, otherwise the original Lucide kind icon: `app-window`
for HTML reviews and variants with a bundle option, `file-text` for text,
`video` for video and `image` for every other review. The icon is
`aria-hidden="true"` and keeps the Lucide classes and paths. The content shows
the title, the truncated question and the public `InboxBadges` in its static
mode with the row's badge labels. Focus reports `FocusedRow`; a click reports
`SelectedRow`; a double click, Enter or Space reports `RequestedOpenReview`,
and the key press cancels its default action.

A change of `rowFocusRequest` while `selectedId` is set makes the list focus
that row and scroll it into view with `block: "nearest"`, using refs and the
shared HTML commands. Because the list sets `restore: false`, an instance
restored by a back navigation is fresh, takes the parent's current props
without comparing a stale saved `rowFocusRequest`, and focuses or scrolls no
row on its own. The list starts no request and reads no browser location.

## Styles

`@easter-review-desk/ui-inbox-list/inbox-list.css` holds the scoped styles.
The integrator loads it after the active theme and after the stylesheets of
the shared toolbar, badges, item, scroll area, empty state, button and
keyboard hint packages; TypeScript sources never import CSS. Selectors stay
within the package's `.review-desk-inbox-list-*` classes and the shared scroll
area slots nested under the list scroll class. The rules reproduce the full
height, zero minimum width, column gap and padding of the root; the flexible
scroll area and its column content with automatic minimum width; the group
column and heading reset; the nowrap, pointer row and its zero minimum width,
truncated description and square 2rem thumbnail with the small corner radius;
and the wrapping footer with the visually hidden key hint text. No literal
colour and no global selector is added.

## Usage

```ts
InboxList(h, {
  props: {
    groups: groups.map((group) => ({
      key: group.key,
      label: group.label,
      count:
        group.label === "" ? "" : translate("number", { value: group.reviews.length }),
      reviews: group.reviews.map((review) => ({
        review,
        badges: badgeLabels(review)
      }))
    })),
    filter,
    labels: {
      inbox: translate("navigation.inbox"),
      empty: translate("navigation.list.empty"),
      noMatch: translate("navigation.list.noMatch"),
      clearFilters: translate("navigation.list.clearFilters"),
      next: translate("navigation.list.next"),
      previous: translate("navigation.list.previous"),
      open: translate("navigation.open"),
      enter: translate("key.enter"),
      toolbar: toolbarLabels
    },
    selectedId,
    popup: config.popup,
    rowFocusRequest
  },
  onEmit: {
    ChangedQuery: ({ query }) => Message.InboxChangedQuery({ query }),
    ChangedKinds: ({ kinds }) => Message.InboxChangedKinds({ kinds }),
    ChangedScope: ({ scope }) => Message.InboxChangedScope({ scope }),
    ChangedGroupBy: ({ groupBy }) => Message.InboxChangedGroupBy({ groupBy }),
    ChangedOrder: ({ order }) => Message.InboxChangedOrder({ order }),
    ClearedIssueFilter: () => Message.InboxClearedIssueFilter(),
    ClearedSessionFilter: () => Message.InboxClearedSessionFilter(),
    RequestedClearFilters: () => Message.InboxClearedFilters(),
    FocusedRow: ({ reviewId }) => Message.InboxFocusedRow({ reviewId }),
    SelectedRow: ({ reviewId }) => Message.InboxSelectedRow({ reviewId }),
    RequestedOpenReview: ({ reviewId }) =>
      Message.InboxOpenedRow({ reviewId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost`, `TestHtmlHost` and the real composed
toolbar and badges. They cover the labels, groups, heading counts, footer,
thumbnails and every kind icon, badge labels, selected row state, row focus,
click, double click and keyboard opening, every toolbar event, both empty
states, the clear-filters reset and search focus, the selected row focus
and scroll command, and a `Router.memory` back navigation proving the list
does not replay a stale row focus or scroll. Run the focused test from this
package with `mise exec -- bun run test`.
