# @easter-review-desk/screen-inbox

The inbox screen in Effect UI. It replaces the React inbox screen by composing
the public `@easter-review-desk/ui-inbox-list/inbox-list` and
`@easter-review-desk/ui-inbox-preview/inbox-preview` entries inside the shared
`@easter-review-desk/ui-resizable` split, and it uses the public review-state
filter, sort and thumbnail rules. The package carries no translations, no
network access, no Chrome dependency, no browser-size reading and no runtime.
The caller owns the filter and the navigation, supplies the desk data and
every localized label or formatter, and applies the reported events.

## Files

- `src/inbox.ts` is the public entry: the issue, layout, label, filter and
  event schemas, the initial filter, the internal shell component with the
  selection state, the document keyboard subscription and the view, and the
  `InboxScreen` view function that prepares the grouped rows and preview data.
- `src/inbox.css` holds the scoped styles.
- `test/inbox.test.ts` mounts the real screen inside a parent harness that
  owns the filter, and checks the wide and narrow layouts, the filtering and
  grouping, the selection and preview, every filter and open event, the document
  keyboard navigation with its guards, the focus and scroll command and the
  empty states.

## Public entry

`@easter-review-desk/screen-inbox/inbox` exports:

- `InboxIssue`: `{ key, title }`, one issue of the desk used for the issue
  group headings.
- `InboxScreenLayout`: `{ firstPct, minPct }`, the starting list share and
  the minimum share of both panels from the caller's configuration.
- `InboxScreenPreviewLabels`: `preview`, `options`, `recommended` and
  `latestNote`, the localized preview texts that are not badge labels.
- `InboxScreenLabels`: `list` (`InboxListLabels`), `preview`
  (`InboxScreenPreviewLabels`) and `resize`, the accessible name of the split
  separator.
- `initialInboxFilter`: `{ query: "", kinds: [], scope: "waiting-user",
  groupBy: "issue", order: "oldest" }`, the starting filter of the inbox.
- `InboxScreenEvents`, a tagged enum of:
  - `ChangedFilter({ filter })` with the complete merged filter after every
    toolbar change, badge filter click or clear action. The parent stores it
    and passes it back as the filter prop.
  - `SelectedReview({ reviewId })` with the selected review id, or `null` when
    no review matches and the selection clears.
  - `RequestedOpenReview({ reviewId })` when the selected review is opened by
    the preview button, a row double click, Enter or Space on a row, or the
    screen keyboard shortcut.
- `createInboxScreen(focus)` binds the active element classification from the host once per mount.
- `InboxScreenOptions` and the resulting `InboxScreen(h, options)`, an `h`-first view
  function:
  - `reviews` and `issues`: all desk reviews and the issue list.
  - `filter`: the current `InboxFilter` owned by the parent.
  - `wide`: whether the caller chose the wide layout. The package has no
    breakpoint of its own.
  - `layout`: the split shares `{ firstPct, minPct }`. The web application
    passes `config.inbox` here.
  - `labels`: `InboxScreenLabels`.
  - `formatCount(total)`: formats a group count; called only for groups with
    a visible heading.
  - `formatScreenshot(width)`: builds the localized alt text of a preview
    screenshot from the shot width.
  - `reviewBadges(review)`: builds the `InboxBadgesLabels` of a review from
    the review, the current time and the active language.
  - `formatWaiting(at)`: builds the localized waiting text of the newest
    comment timestamp.
  - `popup`: optional `InboxToolbarPopup` offsets from the caller's
    configuration.
  - `onEmit`: receives the typed screen events.

## Behaviour

The wrapper filters the reviews with `filterReviews` using the query, kinds,
issue and session keys and the status of the scope (`waiting-user`,
`waiting-agent`, or no status for `all`), sorts them with `sortReviews` by
`oldest` or `newest`, and groups them in first-appearance order as
`groupReviews` does: issue groups use the issue key and append the issue title
when one is supplied, session groups use the session id, kind groups use the
localized kind label from the toolbar labels, and the ungrouped list has the
key `all` and an empty label. Each row carries its review and prepared badge
labels; each review additionally carries the preview screenshots from
`reviewThumbs(review, config.thumbnails.preview)` with the formatted alt text
and the waiting text of its newest comment when it has comments.

The internal shell keeps the selected review id and a row focus request
counter. It starts with the first ordered review selected, or `null` when the
list is empty, and reconciles the selection whenever its props change: if the
selected review is gone it falls back to the first ordered review, emits
`SelectedReview` with the new id, and emits `SelectedReview(null)` when the
list becomes empty.

The list receives the grouped rows, the filter, the list labels, the optional
popup, the selected id and the row focus request. Every toolbar event becomes
a complete filter merged into the current filter and emitted as
`ChangedFilter`. Clearing the issue or session filter removes that key while
keeping the others; the clear-filters action of the empty state resets the
whole filter to `initialInboxFilter`. The preview's issue and session badges
merge their key into the filter as the original badges did. Focusing a row
selects it and emits `SelectedReview` when the selection changed. Clicking a
row on the wide layout selects it; on the narrow layout it emits
`RequestedOpenReview`. Double clicking a row, pressing Enter or Space on a
row, and the preview's open button emit `RequestedOpenReview`. The preview
receives the selected entry's review, prepared screenshots, newest-comment
waiting text and badge labels, with its open and Enter hint texts taken from
the list labels.

On the wide layout the screen renders the split wrapper with the list and the
preview in the horizontal `Resizable` group. The list panel starts at
`layout.firstPct` percent and the preview panel at the remaining share, both
with `layout.minPct` as their minimum; the separator has the handle bar and
`labels.resize` as its accessible name. On the narrow layout the screen
returns the list alone with no split and no preview.

The shell listens for the inbox keyboard shortcuts on the document and is
installed only while a review is selected. `j` and `ArrowDown` move the
selection to the next review, `k` and `ArrowUp` to the previous one, and Enter
opens the selected review. The move selects the target, emits
`SelectedReview`, increments the row focus request so the list focuses and
scrolls the row into view, and stops at the first and last review without an
event. Keys already prevented, keys in an editable field, keys while a modal
is open, repeats and Meta or Control shortcuts are ignored; Alt passes only
with a symbol key, and key names match without regard to case. The document listener uses the original
screen key handler with the focus classification supplied by the host. A
native button keeps Enter and the arrow keys while the letters still move
the selection. A press that a row's own handler consumed arrives with its default
already prevented and is ignored, so Enter on a focused row opens once.

The screen owns no filter and no navigation: it emits events, the parent
stores the filter, passes it back, and opens the requested review.

## Styles

`@easter-review-desk/screen-inbox/inbox.css` holds the scoped styles. The
integrator loads it after the active theme and after the stylesheets of the
shared list, preview, badges, toolbar, resizable and other controls it
composes; TypeScript sources never import CSS. The only selector is the
package's `.review-desk-screen-inbox` class on the wide split wrapper, keeping
the original viewport height minus the 3.5rem app header and the zero minimum
width. No literal colour and no global selector is added.

## Usage

```ts
const InboxScreen = createInboxScreen(() =>
  classifyKeyFocus(selector => Boolean(root.ownerDocument.activeElement?.closest(selector)))
)
InboxScreen(h, {
  reviews: state.reviews,
  issues: state.issues,
  filter,
  wide,
  layout: {
    firstPct: config.inbox.firstPct,
    minPct: config.inbox.minPct
  },
  labels: {
    list: {
      inbox: t("navigation.inbox"),
      empty: t("navigation.list.empty"),
      noMatch: t("navigation.list.noMatch"),
      clearFilters: t("navigation.list.clearFilters"),
      next: t("navigation.list.next"),
      previous: t("navigation.list.previous"),
      open: t("navigation.open"),
      enter: t("key.enter"),
      toolbar: toolbarLabels
    },
    preview: {
      preview: t("navigation.list.preview"),
      options: t("navigation.list.options"),
      recommended: t("navigation.list.recommended"),
      latestNote: t("navigation.list.latestNote")
    },
    resize: t("inbox.resize")
  },
  formatCount: (total) => t("number", { value: total }),
  formatScreenshot: (width) => t("navigation.screenshot", { width }),
  reviewBadges: (review) => badgeLabels(review, state.now, t),
  formatWaiting: (at) => waitingLabel(at, state.now, t),
  popup: config.popup,
  onEmit: {
    ChangedFilter: ({ filter }) => Message.InboxChangedFilter({ filter }),
    SelectedReview: ({ reviewId }) =>
      Message.InboxSelectedReview({ reviewId }),
    RequestedOpenReview: ({ reviewId }) =>
      Message.OpenedReview({ reviewId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost`, `TestHtmlHost` and `TestGlobalEvents` on
the real screen inside a parent harness that owns the filter and forwards the
typed events. They cover the wide split and its sizes and separator, the
narrow list, filtering, sorting and every grouping, the selected row and its
preview, preview badge filters, toolbar filter changes, filter clearing and
the empty-state reset with search focus, the starting and filtered empty
states, row focus, click, double click and keyboard opening in both layouts,
the preview open button, the document navigation keys and their guards, the
row focus and scroll command, and the selection fallback and clearing events.
Run the focused test from this package with `mise exec -- bun run test`.
