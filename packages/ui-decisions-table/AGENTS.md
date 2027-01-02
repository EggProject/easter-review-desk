# @easter-review-desk/ui-decisions-table

The decision log table of the review clients in Effect UI. It replaces the
React `DecisionsTable` and composes the shared
`@easter-review-desk/ui-table`, `@easter-review-desk/ui-scroll-area`,
`@easter-review-desk/ui-empty`, `@easter-review-desk/ui-badge`,
`@easter-review-desk/ui-button` and `@easter-review-desk/ui-review-decision`
packages. The package carries no translations, starts no network request,
reads no current time and owns no selection state.

## Public entry

`@easter-review-desk/ui-decisions-table/decisions-table` exports:

- `DecisionsTableLabels`: the seven localized column names (`identifier`,
  `decision`, `item`, `issue`, `session`, `when`, `note`), the localized
  `empty` message and the `outcomes` labels (`ReviewOutcomeLabels`).
- `DecisionsTableRow`: `{ decision, label, waiting, note, detailsLabel }`.
  `decision` is the domain `Decision`; `label` is the already localized
  decision choice line; `waiting` is the localized waiting text computed from
  a fixed current time; `note` is the first-line note preview; `detailsLabel`
  is the accessible name of the row's details button.
- `DecisionsTableProps`: `{ rows, labels }`.
- `DecisionsTableEvents`: `DecisionOpened({ decisionId })`.
- `DecisionsTable`, a schema-backed component. With no rows it renders the
  shared empty state with the empty title. Otherwise it renders the horizontal
  shared scroll area containing a max-content width block, the shared table
  container and the table with the seven column headers and one row per
  entry. Each row shows the details button with the decision id in a code
  element and the details `aria-label`, the secondary outcome badge with the
  decision choice line, the review title, issue key, session id, waiting text
  and the single-line truncated note preview.

Clicking a row, including its details button, focuses that row's details
button with the HTML focus command and then reports `DecisionOpened`. The
parent loads the detail and opens the sheet; when the sheet closes, focus
returns to the focused details button. The table never opens a sheet or
changes the rows itself.

## Styles

`@easter-review-desk/ui-decisions-table/decisions-table.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared controls it composes; TypeScript sources never
import CSS. Selectors stay within this package's `.review-desk-decisions-table*`
classes and use the active theme variables. The rules keep the row pointer,
the max-content full-width wrapper, the link-style details button with its
focus ring, the stacked outcome and choice line, the 14rem truncated note
preview and the monospace code. No literal color and no global selector is
added.

## Usage

```ts
DecisionsTable(h, {
  props: {
    rows: [
      {
        decision,
        label: decisionLabel(decision, translate),
        waiting: waitingLabel(decision.at, fixedNow, translate),
        note: firstDecisionNote(decision, translate),
        detailsLabel: translate("navigation.decision.details", { id: decision.id })
      }
    ],
    labels: {
      identifier: translate("navigation.decision.identifier"),
      decision: translate("navigation.decision.decision"),
      item: translate("navigation.decision.item"),
      issue: translate("navigation.issue"),
      session: translate("navigation.session"),
      when: translate("navigation.decision.when"),
      note: translate("navigation.decision.note"),
      empty: translate("navigation.decision.empty"),
      outcomes: {
        accepted: translate("decision.accepted"),
        "accepted-with-changes": translate("decision.changed"),
        rejected: translate("decision.rejected")
      }
    }
  },
  onEmit: {
    DecisionOpened: ({ decisionId }) =>
      Message.RequestedDecision({ decisionId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real component
inside a parent harness. They cover the scrollable table and container, the
seven headers with column scope, both rows and their cells, outcome badges,
choice lines, notes, the empty state, row and details-button activation with
focus and the typed event, rows becoming empty, and the event constructor.
Run the focused test from this package with `mise exec -- bun run test`.
