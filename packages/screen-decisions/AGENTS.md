# @easter-review-desk/screen-decisions

The decision log screen in Effect UI. It replaces the React `DecisionsScreen`
and composes the public `@easter-review-desk/ui-decisions-toolbar`,
`@easter-review-desk/ui-decisions-table` and
`@easter-review-desk/ui-decision-sheet` packages. The package carries no
translations, starts no network request, searches no server and reads no
current time.

## Public entry

`@easter-review-desk/screen-decisions/decisions` exports:

- `DecisionsScreenLabels`: `{ screen, toolbar, table, sheet }`, combining the
  region name of the section with the labels of the shared toolbar, table and
  details sheet.
- `DecisionsScreenSelection`: `{ open, detail, text }`. The parent supplies
  the selected `DecisionDetail`, the already localized decision text and
  whether the sheet is open.
- `DecisionsScreenEvents`, a tagged enum of:
  - `ChangedFilter({ filter })` with the merged query, issue and outcome
    filter after every toolbar change.
  - `RequestedDecision({ decisionId })` when a table row asks for its detail.
  - `RequestedCloseDecision({ reason })` when the sheet asks to close.
  - `SettledDecision({ open })` when the sheet settles.
  - `RequestedOpenReview({ reviewId, decisionId })` when the sheet's Open
    item action asks to open the review.
- `initialDecisionsFilter`: `{ query: "", issue: "all", outcome: "all" }`, the
  starting filter a parent can use when it owns the filter state.
- `DecisionsScreenOptions` and `DecisionsScreen(h, options)`, an `h`-first
  view function. `filter` is required:
  - `filter`: the current `DecisionsFilter` owned by the parent. The screen
    holds no filter state and renders this value.
  - `busy` and the optional filtered `rows`: the parent owns the search
    result. While `rows` is absent the busy wrapper is empty; an empty array
    shows the table's empty state.
  - `issues` and the optional `select` popup and select configuration.
  - `selection`: the optional selected decision sheet state.
  - `labels`: `DecisionsScreenLabels`.
  - `formatScreenshot(width)`: builds the localized screenshot label for the
    thumbnail shot of the selected round.
  - `resolveSvg(shot)`: optional prepared object URL for an archived SVG
    shot, passed through to the sheet.
  - `onEmit`: receives the typed screen events.

## Behaviour

The screen mounts an internal shell component with no model state. The
parent owns the filter and passes it as `filter`; the toolbar receives that
filter and reports query, issue and outcome changes. The shell merges each
change into the supplied filter prop and emits `ChangedFilter` without
storing it: the parent applies the event, searches, and passes the new
filter back. Because the prop is authoritative, the screen starts with any
filter the parent supplies, such as a previously active filter, and follows
external changes the parent makes. It emits nothing on mount. Clearing the
query reports the empty query while keeping the chosen issue and outcome.
The parent performs its search and supplies `busy` and `rows`; the screen
shows the table only once `rows` is defined, inside the wrapper with
`aria-busy` set from `busy`.

A row activation is reported as `RequestedDecision`; the table has already
focused that row's details button. When the parent supplies a selection, the
screen computes the thumbnail shot of the round with `decisionThumbnail`,
builds the screenshot label with `formatScreenshot(shot.width)`, resolves an
optional SVG object URL with `resolveSvg(shot)` and mounts the shared details
sheet. Sheet close, settle and open-review requests are forwarded as screen
events; the parent updates `selection.open` and navigates. Because the table
focused the details button before the sheet opened, closing the sheet returns
focus to that button. The screen never fetches a detail, searches decisions
or navigates itself.

## Styles

`@easter-review-desk/screen-decisions/decisions.css` holds the scoped styles.
The integrator loads it after the active theme and after the stylesheets of
the shared controls it composes; TypeScript sources never import CSS. The
only rule keeps the original section as a box-border, minimum-width-zero
column with a 1rem gap and 1rem padding, using only the package's own
`.review-desk-screen-decisions` class. No literal color and no global
selector is added.

## Usage

```ts
DecisionsScreen(h, {
  filter: model.filter,
  busy: model.busy,
  rows: model.rows,
  issues: model.issues,
  selection: model.selection,
  labels: {
    screen: translate("navigation.decisions"),
    toolbar: toolbarLabels,
    table: tableLabels,
    sheet: sheetLabels
  },
  select: {
    sideOffset: config.popup.sideOffset,
    alignOffset: config.popup.alignOffset,
    alignItemWithTrigger: config.select.alignItemWithTrigger
  },
  formatScreenshot: (width) =>
    translate("navigation.screenshot", { width }),
  resolveSvg: preparedSvgForShot,
  onEmit: {
    ChangedFilter: ({ filter }) => Message.SearchDecisions({ filter }),
    RequestedDecision: ({ decisionId }) =>
      Message.ReadDecision({ decisionId }),
    RequestedCloseDecision: ({ reason }) =>
      Message.CloseDecision({ reason }),
    SettledDecision: ({ open }) => Message.SettledDecision({ open }),
    RequestedOpenReview: ({ reviewId, decisionId }) =>
      Message.OpenReview({ reviewId, decisionId })
  }
})
```

The parent stores the filter it owns, starts it from `initialDecisionsFilter`
or a previously active value, and searches the decision log when
`ChangedFilter` arrives, including matching the query text against the
decision id, review title, option label and note, then passes the stored
filter back and supplies `busy` and `rows`; it loads the detail when
`RequestedDecision` arrives, stores the returned `DecisionSheetText`, sets
`selection.open` to false on `RequestedCloseDecision` and navigates on
`RequestedOpenReview`.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real screen inside a parent
harness with the real toolbar, table and sheet. They cover the labeled
section, busy state, absent rows and later rows, merging and clearing query,
issue and outcome filters, starting with an active filter supplied by the
parent and following external filter changes, opening the selected detail
sheet with its formatted and resolved image, opening the review, closing
through the close button and Escape with focus returning to the row details
button, the empty result state, the initial filter and the typed events. Run
the focused test from this package with `mise exec -- bun run test`.
