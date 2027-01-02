# @easter-review-desk/ui-decisions-toolbar

The filter toolbar of the decision log in Effect UI. It replaces the React
`DecisionsToolbar` and composes the shared
`@easter-review-desk/ui-field`, `@easter-review-desk/ui-input-group`,
`@easter-review-desk/ui-select` and `@easter-review-desk/ui-toggle-group`
packages. The package carries no translations, starts no network request and
reports every filter change as a typed event.

## Public entry

`@easter-review-desk/ui-decisions-toolbar/decisions-toolbar` exports:

- `DecisionsOutcome`: `"all"` or a domain `Outcome` (`"accepted"`,
  `"accepted-with-changes"`, `"rejected"`).
- `DecisionsFilter`: `{ query, issue, outcome }` and `allDecisions`, the
  `"all"` value of both the issue and the outcome filter.
- `DecisionsIssueOption`: `{ value, label }`, one configured issue entry.
- `DecisionsToolbarLabels`: `{ search, issue, allIssues, outcome, all,
  accepted, changes, rejected }`. `accepted`, `changes` and `rejected` are the
  toolbar's outcome toggle labels, which can differ from the decision badge
  outcome labels.
- `DecisionsToolbarSelect`: optional `sideOffset`, `alignOffset` and
  `alignItemWithTrigger` values from the caller's popup and select
  configuration.
- `DecisionsToolbarProps`: `{ filter, issues, labels, select? }`.
- `DecisionsToolbarEvents`: `ChangedQuery({ query })`,
  `ChangedIssue({ issue })` and `ChangedOutcome({ outcome })`.
- `DecisionsToolbar`, a schema-backed component. It owns only whether the
  issue select popup is open. The caller owns the filter values and passes
  them back.

## Behaviour

The search field is a shared field group with a visually hidden label linked
to the `decisions-query` id, the shared input group with the start addon
carrying the Lucide Search icon (`aria-hidden="true"`) and the controlled
search input of type `search` with the caller's placeholder. Every input
event reports `ChangedQuery`, including the empty text after clearing.

The issue select shows the all-issues entry followed by the caller's issues,
uses the caller's popup and select settings, names its trigger with the issue
label and reports `ChangedIssue` when an option is picked. Escape, outside
presses, arrow keys and typeahead stay in the shared select; the trigger
carries the original maximum width.

The outcome toggle group is the outline small variant with wrapping items and
the caller's outcome group label. It shows the four choices in the original
order: all, accepted, with changes and rejected. It reports `ChangedOutcome`
when another choice is pressed and ignores pressing the already selected
choice.

## Styles

`@easter-review-desk/ui-decisions-toolbar/decisions-toolbar.css` holds the
scoped styles. The integrator loads it after the active theme and after the
stylesheets of the shared controls it composes; TypeScript sources never
import CSS. Selectors stay within this package's
`.review-desk-decisions-toolbar*` classes and use the active theme variables.
The rules keep the wrapping row, the full-width search field that becomes
16rem at the 40rem breakpoint, the visually hidden label, the display-contents
select wrapper, the full-width limit of the issue trigger and the wrapping
outcome group. No literal color and no global selector is added.

## Usage

```ts
DecisionsToolbar(h, {
  props: {
    filter: model.filter,
    issues: issueOptions,
    labels: {
      search: translate("navigation.decision.search"),
      issue: translate("navigation.issue"),
      allIssues: translate("navigation.decision.allIssues"),
      outcome: translate("navigation.decision.outcome"),
      all: translate("navigation.all"),
      accepted: translate("navigation.decision.accepted"),
      changes: translate("navigation.decision.changes"),
      rejected: translate("navigation.decision.rejected")
    },
    select: {
      sideOffset: config.popup.sideOffset,
      alignOffset: config.popup.alignOffset,
      alignItemWithTrigger: config.select.alignItemWithTrigger
    }
  },
  onEmit: {
    ChangedQuery: ({ query }) => Message.ChangedFilterQuery({ query }),
    ChangedIssue: ({ issue }) => Message.ChangedFilterIssue({ issue }),
    ChangedOutcome: ({ outcome }) =>
      Message.ChangedFilterOutcome({ outcome })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real component
inside a parent harness. They cover the search field and its label, icon and
input parts; the issue trigger and value; the four outline small outcome
toggles; the forwarded select configuration; query edits and clearing; opening
the issue select, picking an option and closing on Escape; outcome changes and
ignoring the pressed choice; changed labels; and the typed event constructors.
Run the focused test from this package with `mise exec -- bun run test`.
