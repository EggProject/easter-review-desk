# @easter-review-desk/ui-command-palette

The shared command palette of the web application and the Chrome extension. It
composes the shared `Command` and `CommandDialog` of
`@easter-review-desk/ui-command/command` into the original palette behavior:
the palette toggles on Command/Control plus the configured key, Escape leaves
the search text and the screen unchanged, the review list shows waiting
reviews and jump destinations while the query is empty, and a non-empty query
shows the caller's matching reviews and decisions. The package has no copy of
its own, performs no search, and carries no translations: the caller supplies
the translated labels, the configured palette key, and the already filtered
result lists.

## Public entry

`@easter-review-desk/ui-command-palette/command-palette` exports:

- `CommandPalette`, a headless `Html.component`. Its `CommandPaletteProps` are:
  - `open`: whether the palette dialog is open; the caller owns it.
  - `paletteKey`: the caller's configured palette key, such as `k`, matched
    without regard to case against Command or Control plus that key with no
    Alt modifier. A matching document keydown cancels the browser default and
    reports `RequestedOpenChange` with the opposite of `open`.
  - `labels` (`CommandPaletteLabels`): the translated `title`, `description`,
    `placeholder`, accessible `list` name, `empty` message, searching review
    group heading `items`, idle waiting group heading `waiting`, decision
    group heading `decisions` and jump group heading `jump`.
  - `reviews` (`CommandPaletteReview` array): while the query is empty, the
    waiting reviews in the caller's display order; while searching, the
    caller's matching reviews. Each has an `id` and `title`.
  - `decisions` (`CommandPaletteDecision` array): the caller's matching
    decisions for a non-empty query, each with `id`, the already translated
    option `label` and `reviewTitle`. An entry's visible text is
    `id label reviewTitle` with single spaces.
  - `destinations` (`CommandPaletteDestination` array): the jump targets while
    the query is empty, each with the caller's screen key `value` and
    translated `label`.
- `CommandPaletteEvents`, a tagged enum of:
  - `QueryChanged({ query })` when the search field text changes.
  - `RequestedOpenChange({ open })` when the configured keyboard shortcut asks
    the caller to open or close the palette.
  - `RequestedClose({ reason })` for every dialog close request except
    Escape; Escape is ignored by the palette, so the dialog and the search
    text stay as they are.
  - `PickedReview({ reviewId })`, `PickedDecision({ decisionId })` and
    `PickedDestination({ destination })` when a review, decision or jump
    destination is chosen with Enter or a click.
  - `Settled({ open })` when the dialog transition settles.
- `CommandPaletteLabels`, `CommandPaletteReview`, `CommandPaletteDecision`,
  `CommandPaletteDestination` and `CommandPaletteProps`: schema and type
  exports.

The palette mirrors the search text in its model so it can choose the waiting
or searching heading and the empty state without owning the search. When the
caller closes the palette (`open` goes from `true` to `false`), the palette
resets its mirrored text. The caller clears its own query when it accepts
`RequestedClose`, closes through `RequestedOpenChange` with `false`, or
handles a pick event, as the original palette cleared the text when closing or
choosing. Reopening the dialog mounts a fresh `Command`, so the search field
starts empty. The shared `Command` keeps the search field focused, highlights
the first available option, moves with the arrow keys and activates with Enter
or a click.

## Styles

`@easter-review-desk/ui-command-palette/command-palette.css` exists as the
package's stylesheet entry and holds no rules, because the palette composes
the shared `Command` and `CommandDialog` without adding an element of its own.
The integrator loads the shared `@easter-review-desk/ui-command/command.css`
after the active theme; TypeScript sources never import CSS. That stylesheet
keeps the original command list, input, group and item look and the centered
top-third dialog with its hidden header, overlay and popover surface.

## Usage

```ts
CommandPalette(h, {
  props: {
    open: model.paletteOpen,
    paletteKey: config.keys.palette,
    labels: {
      title: t("navigation.search"),
      description: t("navigation.palette.description"),
      placeholder: t("navigation.palette.placeholder"),
      list: t("ui.suggestions"),
      empty: t("navigation.palette.empty"),
      items: t("navigation.palette.items"),
      waiting: t("navigation.status.user"),
      decisions: t("navigation.decisions"),
      jump: t("navigation.palette.jump")
    },
    reviews: model.searching
      ? searchResults.reviews.map(({ id, title }) => ({ id, title }))
      : waiting.map(({ id, title }) => ({ id, title })),
    decisions: model.searching
      ? searchResults.decisions.map((decision) => ({
          id: decision.id,
          label: decisionLabel(decision, t),
          reviewTitle: decision.reviewTitle
        }))
      : [],
    destinations: [
      { value: "inbox", label: t("navigation.inbox") },
      { value: "decisions", label: t("navigation.decisions") },
      { value: "submissions", label: t("navigation.submissions") }
    ]
  },
  onEmit: {
    QueryChanged: ({ query }) => Message.ChangedPaletteQuery({ query }),
    RequestedOpenChange: ({ open }) =>
      Message.RequestedPaletteOpen({ open }),
    RequestedClose: ({ reason }) =>
      Message.RequestedPaletteClose({ reason }),
    PickedReview: ({ reviewId }) => Message.OpenedReview({ reviewId }),
    PickedDecision: ({ decisionId }) =>
      Message.OpenedDecision({ decisionId }),
    PickedDestination: ({ destination }) =>
      Message.OpenedScreen({ destination }),
    Settled: ({ open }) => Message.SettledPalette({ open })
  }
})
```

The parent computes the search results from the review state with the active
language, stores the query, clears it when closing or choosing, and performs
the navigation. The leave guard stays with the parent.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost` and `TestGlobalEvents` on the real
component inside a parent harness that performs the simple search. They cover
the idle waiting group and jump destinations, the empty state and decision
results while searching, picking a decision, review and destination, closing
resets the query, Escape keeping the dialog and text while other close
requests report their reason, the Command and Control shortcut toggling with
the default cancelled and Alt or other keys ignored, and translated labels
updating while the open palette keeps the text and focus. Run the focused test
from this package with `mise exec -- bun run test`.

## Rules

Follow the root [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the shared `Command` and `CommandDialog` composition: do not duplicate
searching, filtering, keyboard navigation, dialog focus or ARIA logic, and do
not add built-in copy, new dependencies or selectors of another package. The
caller supplies every translation and result list. No timer, no sleep and no
polling belongs in the package or its tests.
