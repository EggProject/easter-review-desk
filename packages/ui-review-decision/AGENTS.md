# @easter-review-desk/ui-review-decision

The decision panel of a review: the option radio group, the comment field, the
three decision actions and their hints while a review waits for the user, and
the outcome alert with its summary afterwards. The package holds no
translations, starts no network request and keeps the selected option in the
shared `@easter-review-desk/ui-review-draft` provider.

## Public entry

`@easter-review-desk/ui-review-decision/review-decision` exports:

- `ReviewDecision`, a component that reads `reviewDraft` from the nearest
  `ReviewDraftProvider`. Its props are `review` (the domain `Review`), `labels`
  (`ReviewDecisionLabels`), `statusLabel` (the localized status text used when
  there is neither a known decision nor a decision id), and the optional
  `decision` (domain `Decision`), `summary` (`ReviewDecisionSummary`),
  `sending` and `blocked` flags. `sending` disables the comment field and all
  three buttons; `blocked` disables only the buttons when the screen cannot
  leave. Its Model holds the comment text and resets it when `review.id`
  changes, when the status leaves `waiting-user`, or when a new round arrives.
  The component is controlled from outside: the selected option is a prop of
  the provider, and the parent receives every confirmed intent.
- `ReviewDecisionEvents`: `RequestedDecision`, carrying `outcome`, the trimmed
  `note` and, for an accepted outcome with a selected option, the `optionId`.
  A rejection never carries an option id, and a decision the server would
  refuse is never emitted. Record the decision in the parent.
- `ReviewDecisionEvents` also carries `ChangedNote({ note })`, sent on every
  comment edit and with an empty `note` when the panel clears its draft: on a
  review change, when the status leaves `waiting-user`, or when a new round
  arrives. The parent reports the non-blank `note` to the leave guard and
  clears it when the empty note arrives, so an unsent note cannot be lost on
  leaving. The note stays in the panel while the same decision is shown,
  including across tab switches and other prop changes.
- `ReviewDecisionProps`, `ReviewDecisionLabels` and `ReviewDecisionSummary`.
  The labels cover the option legend, the recommended badge, the comment
  label, the three buttons, both hints and the three outcome labels. The
  summary lines are the caller's localized choice, notes and waiting text,
  shown only when the matching decision and a summary are both supplied.
  `DecisionNotes` from `@easter-review-desk/ui-decision-text/decision-text`
  renders the same paragraphs as the round history.
- `decisionProblem(review, { outcome, optionId, note })` and
  `outcomeLabel(outcome, labels)` with their types from `src/summary.ts`, also
  exported here. `decisionProblem` returns `"kind"` for a batch review,
  `"option"` for an unknown option id or a missing option on an accepted
  review that offers options, `"note"` for an empty or blank comment on a
  change or rejection, and `undefined` otherwise. A button is disabled exactly
  when this returns a problem.

The review is a waiting form only while `review.status === "waiting-user"`.
For every other status the component renders the summary alert: the outcome
label of the decision whose id matches `review.decisionId`, else
`review.decisionId`, else `statusLabel`. The optional summary description
renders the choice, each note as its own paragraph and the waiting text.

## Styles

`@easter-review-desk/ui-review-decision/review-decision.css` holds the styles
of the action row, the destructive rejection button and the summary
description. Load it after the active theme and after the stylesheets of the
shared controls it composes. Selectors stay within the package's own
`.review-desk-review-decision-*` classes and the active theme variables, with
no fixed colours and no global selectors.

## Usage

```ts
const DecisionPanelMessage = UiSchema.TaggedEnum({
  ChangedDraftOption: { optionId: Schema.NullOr(Schema.String) },
  ChangedNote: { note: Schema.String },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  }
})

const DecisionPanelEvents = UiSchema.TaggedEnum({
  ChangedOption: { optionId: Schema.NullOr(Schema.String) },
  ChangedNote: { note: Schema.String },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  }
})

const DecisionPanel = Html.component({
  name: "DecisionPanel",
  props: Schema.Struct({ review: Review, sending: Schema.Boolean }),
  model: Schema.Null,
  message: DecisionPanelMessage,
  events: DecisionPanelEvents
}).make({
  init: () => null,
  update: {
    ChangedDraftOption: ($, { optionId }) =>
      $.emit(DecisionPanelEvents.ChangedOption({ optionId })),
    ChangedNote: ($, { note }) =>
      $.emit(DecisionPanelEvents.ChangedNote({ note })),
    RequestedDecision: ($, { outcome, note, optionId }) =>
      $.emit(
        DecisionPanelEvents.RequestedDecision({
          outcome,
          note,
          ...(optionId === undefined ? {} : { optionId })
        })
      )
  },
  view: (h) =>
    ReviewDraftProvider(h, {
      props: {},
      onEmit: {
        ChangedOption: ({ optionId }) =>
          DecisionPanelMessage.ChangedDraftOption({ optionId })
      },
      view: () =>
        ReviewDecision(h, {
          props: {
            review: h.props.review,
            labels,
            statusLabel: statusLabel(h.props.review.status),
            sending: h.props.sending
          },
          onEmit: {
            ChangedNote: ({ note }) =>
              DecisionPanelMessage.ChangedNote({ note }),
            RequestedDecision: ({ outcome, note, optionId }) =>
              DecisionPanelMessage.RequestedDecision({
                outcome,
                note,
                ...(optionId === undefined ? {} : { optionId })
              })
          }
        })
    })
})
```

A parent that owns the option passes `props: { optionId }` to
`ReviewDraftProvider`, stores `ChangedOption` and passes the stored value
back; without it the provider keeps the selection itself. When the displayed
review changes, remount or key the provider or supply its controlled
`optionId`, so the option picked for the previous review does not carry over;
the panel resets its own comment on a review change, when the status leaves
`waiting-user` or when a new round arrives, and reports the cleared note as
`ChangedNote`. The parent maps its `RequestedDecision` event to the server
request and reports the non-blank `ChangedNote` text as the note draft to the
leave guard.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component inside a parent
harness and `ReviewDraftProvider`. They cover the rendered options, badge,
descriptions, hints, button states for every `decisionProblem` branch, picking
with click and arrow keys, the accepted, changed and rejected event payloads,
the note edits and the empty-note report that clears the parent's leave
guard, the `waiting-user` → `waiting-agent` → `waiting-user` reset, the note
reset on a new round while keeping it for the same round, the controlled and
uncontrolled draft, the `sending` and `blocked` flags, the comment reset on a
review change, every summary branch, and the pure rules.
Run the focused test from this package with `mise exec -- bun run test`.
