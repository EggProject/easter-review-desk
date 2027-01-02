# @easter-review-desk/ui-review-side-panel

The side panel of a review in Effect UI. It composes the shared
`@easter-review-desk/ui-tabs` with the finished
`@easter-review-desk/ui-review-decision` and the public `ReviewComments`,
`ReviewRounds` and `ReviewFacts` entries of
`@easter-review-desk/ui-review-details` into the decision, comments, rounds
and facts tabs of the original React side panel. The package has no copy of
its own, no network access, no Chrome dependency and no runtime. It carries
no translations and reports every edit or request to its parent as a typed
event.

## Files

- `src/review-side-panel.ts` is the public entry: the tab, label and event
  schemas, the internal `ReviewSidePanelShell` component around `Tabs`, and
  the `ReviewSidePanel` view function that resolves the counted tab labels
  and mounts the shell.
- `src/review-side-panel.css` holds the scoped styles.
- `test/review-side-panel.test.ts` mounts the real panel in a parent harness
  with `ReviewDraftProvider` and checks the DOM, the tabs, the keep-mounted
  panels, the events and the composed controls.

## Public entry

`@easter-review-desk/ui-review-side-panel/review-side-panel` exports:

- `ReviewSidePanelTab`: the literal union `"decision"`, `"comments"`,
  `"rounds"`, `"facts"`, in display order.
- `ReviewSidePanelTabLabels`: the fixed localized labels `decision` and
  `facts`.
- `ReviewSidePanelLabels`: `{ tabs, decision, statusLabel, comments, rounds,
  facts }`. `tabs` is `ReviewSidePanelTabLabels`, `decision` is
  `ReviewDecisionLabels`, `statusLabel` is the decision panel's localized
  status fallback, and the other three are the label schemas of
  `@easter-review-desk/ui-review-details`.
- `ReviewSidePanelEvents`, a tagged enum of:
  - `SelectedTab({ tab })` when another tab is selected.
  - `RequestedDecision({ outcome, note, optionId? })`, forwarded from
    `ReviewDecision` with the trimmed note and the accepted option id.
  - `ChangedComment({ text })` and `RequestedComment({ text })` for the
    controlled comment field and the trimmed comment submission.
- `ReviewSidePanelOptions` and `ReviewSidePanel(h, options)`, an `h`-first
  view function. The options are `review` (the domain `Review`), `labels`
  (`ReviewSidePanelLabels`), `initialTab` (`ReviewSidePanelTab`, the
  application passes `config.reviewTab`), the optional `decision`,
  `decisionSummary`, `decisionSending`, `decisionBlocked`,
  `commentSending`, `popup` (`ReviewDetailsPopup` from the details package)
  and `decisionSlot`, the comment entries `comments`, the controlled
  `commentText`, the round entries `rounds`, the facts fields `facts`
  (`ReviewFactsFields`), the two formatters `formatComments(total)` and
  `formatRounds(total)`, and the optional typed `onEmit`.
- `ReviewSidePanel`, which mounts the internal shell. A change of the counts,
  labels, entries, decision or facts updates the panel without resetting the
  selected tab; the shell keeps the selected tab in its model, initialized
  from `initialTab`.

## Behaviour

The panel renders the shared `Tabs` with value classes on the root, the tab
list and the decision panel. The list carries the four tabs in the original
order: the fixed decision label, the comments label formatted from the
comment count, the rounds label formatted from the round count, and the
fixed facts label. The decision and comments panels are kept mounted; the
rounds and facts panels are mounted only while active, as in the original
component.

The decision panel shows the review question paragraph at the top and then
either the supplied `decisionSlot` view content or the shared
`ReviewDecision` with the decision labels, status fallback, optional decision,
summary and the two flags. The comments panel renders `ReviewComments` with
the entries, labels, controlled text, sending flag and popup; the rounds
panel renders `ReviewRounds`; the facts panel renders a wrapper holding
`ReviewFacts` with the facts fields and labels.

The panel starts no request and holds no comment text, decision or option
state. `ReviewDecision` reads the draft option from the nearest
`ReviewDraftProvider`; the caller mounts the panel inside the frame or its
own provider, and the provider outlives tab switches. The selected tab is
kept in the shell model, so tab switches do not remount the kept decision
and comments panels: the decision note, the selected draft option and the
controlled comment field keep their state. When `commentSending` turns from
true to false, `ReviewComments` focuses the comment field. Every tab switch,
decision request, comment edit and comment submission is forwarded as a
`ReviewSidePanelEvents` event through `onEmit`; the parent records the
decision, stores the comment text, clears it on a successful save and ends
sending in both the success and the error path.

## Styles

`@easter-review-desk/ui-review-side-panel/review-side-panel.css` holds the
scoped styles. The integrator loads it after the active theme and after the
stylesheets of the shared tabs, decision control and review details packages;
TypeScript sources never import CSS. Selectors stay within this package's
`.review-desk-review-side-panel-*` classes and the tab roles it composes,
using the active theme variables. The rules reproduce the original root
padding and minimum width, the wrapping full-width tab list, the review
question paragraph and the column gap of the decision panel and the facts
wrapper. The decision panel column layout applies only while the panel is
not hidden, so the shared hidden panel stays hidden. No literal color and no
global selector is added.

## Usage

```ts
ReviewSidePanel(h, {
  review: model.review,
  labels: {
    tabs: {
      decision: t("review.decision"),
      facts: t("review.facts")
    },
    decision: decisionLabels,
    statusLabel: waitingStatusLabel(model.review.status, t),
    comments: commentLabels,
    rounds: roundLabels,
    facts: factLabels
  },
  initialTab: config.reviewTab,
  decision: model.decision,
  decisionSummary: model.decisionSummary,
  decisionSending: model.decisionSending,
  decisionBlocked: model.decisionBlocked,
  comments: model.comments,
  commentText: model.commentText,
  commentSending: model.commentSending,
  rounds: model.rounds,
  facts: model.facts,
  popup: config.popup,
  formatComments: (total) => formatTab("review.comments", total),
  formatRounds: (total) => formatTab("review.rounds", total),
  decisionSlot: batchDecision,
  onEmit: {
    SelectedTab: ({ tab }) => Message.SelectedTab({ tab }),
    RequestedDecision: ({ outcome, note, optionId }) =>
      Message.RequestedDecision({ outcome, note, optionId }),
    ChangedComment: ({ text }) => Message.ChangedComment({ text }),
    RequestedComment: ({ text }) => Message.RequestedComment({ text })
  }
})
```

The formatters return the text before the catalogue's `<part>` marker,
the localized count and the text after it. The tab keeps these three
text nodes so the count uses the same spacing as the original.
`decisionSlot` is optional; when omitted the panel renders the shared
decision control.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real panel inside a parent
harness with `ReviewDraftProvider`. They cover the four tabs with formatted
counts, the default and configured initial tab, the question and composed
decision form, the hidden keep-mounted panels, click selection with typed
`SelectedTab` events, arrow and Home and End focus movement, draft, note and
comment persistence across tabs, forwarded decision and comment events and
parent-side clearing, the review change updating labels and content while
keeping the tab, the decision summary and status fallback, the sending and
blocked flags with focus return, the decision slot with its own event, and
the typed event schemas. Run the focused test from this package with
`mise exec -- bun run test`.
