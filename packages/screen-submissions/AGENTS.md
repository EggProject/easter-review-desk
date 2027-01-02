# @easter-review-desk/screen-submissions

The submissions overview and assignment screen in Effect UI. It groups the
submissions into the unassigned and assigned groups, renders one public
`SubmissionCard` per submission, and opens the public `AssignDialog` for the
clicked card. It reproduces the original React submissions screen with no
network access, no Chrome dependency, no runtime and no translations of its
own, and reports each assignment request to its parent as a typed event.

## Files

- `src/submissions.ts` is the public entry: the label and event schemas,
  the options interface, the internal stateful shell component and the
  `SubmissionsScreen` view function that groups the submissions and
  resolves the formatted per-item texts through caller-supplied functions.
- `src/submissions.css` holds the scoped styles.
- `test/submissions.test.ts` mounts the real screen through `HtmlScene`,
  `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` inside a parent
  harness and checks the groups, ordering, cards, dialog, events, focus and
  live language changes.

## Public entry

`@easter-review-desk/screen-submissions/submissions` exports:

- `SubmissionsScreenLabels`: `{ title, unassigned, assigned, empty, dialog }`.
  `dialog` is the `AssignDialogLabels` of the assign dialog; its `assign`
  label is also the card button text.
- `SubmissionsScreenEvents`, a tagged enum with
  `RequestedAssign({ attempt, submissionId, assignment })`.
- `SubmissionsScreenOptions<Msg>`: `submissions`, `sessions`, `issues`,
  `labels`, the formatter functions `formatCount(total)`,
  `formatSent(submission)`, `formatImageAlt(pageTitle, number)`,
  `formatAssignPage(pageTitle)` and `formatDescription(pageTitle)`, optional
  `select` (`AssignDialogSelect`), `active`, `notificationsKeyCode`, `result` (`AssignmentResult`)
  and optional typed `onEmit`.
- `SubmissionsScreen(h, options)`, the `h`-first view function.

## Behaviour

The screen starts from `submissionGroups` in
`@easter-review-desk/review-state/lib/submission-view`, so each group is
ordered newest first by `sentAt`. It renders the root region named by
`labels.title` with its `h1` title, then the unassigned group and the
assigned group, each a region named by its group label and holding a heading
formatted from that label and the group count. An empty group renders the
shared `Empty` with its header and title using `labels.empty`. A non-empty
group renders its cards in a wrapping container, each built from the public
`@easter-review-desk/ui-submission-card/submission-card` component with the
formatted sent line, assign label, accessible assign name and one image
alternative text per mark. The assigned group heading has `tabindex="-1"`
and no visible outline, so it can receive focus after a successful
assignment.

Pressing a card's assign button records that submission as selected and
mounts the public `@easter-review-desk/ui-assign-dialog/assign-dialog`
component open with that submission and its formatted description. A refresh
can update the translated description. If the card disappears while the request
is pending, the dialog keeps its original submission and the chosen target
until the user cancels or the assignment succeeds. The dialog receives the offered sessions and issues, the dialog labels, the
optional select settings and the optional latest assignment result. Its
`RequestedAssign` event is forwarded unchanged as the screen's typed
`RequestedAssign`, carrying the attempt, submission id and chosen target. The parent performs the request, updates the submissions and
returns the original `attempt` and `submissionId` with the outcome in `options.result`. The screen performs no request and
changes no submission itself.

Keep the screen mounted with `active: false` when navigating away.
This clears the selection and hides the cards while keeping notices available.
Pass the client's notifications key in `notificationsKeyCode`. A late response
can update the notices without disturbing a different request.
A matching success closes the dialog and emits its closed event.
The screen clears the selected submission, marks the assigned group heading
with `data-final-focus` set to `AssignDialogPopupId`, and focuses that
heading with an `HtmlCommand.Focus` command. On cancel or an accepted
backdrop press it clears the selected submission and the marker, so the
shared dialog restores focus to the card button that opened it. The assign
dialog stays mounted while no card is selected: its notification region and
success notice therefore remain visible after the dialog closes, and live
language changes retranslate its open choices and existing notices. A
failed or missing result keeps the dialog open with the chosen targets and
shows its error notice, and the parent can retry.

## Styles

`@easter-review-desk/screen-submissions/submissions.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the assign dialog and submission card packages; TypeScript
sources never import CSS. Selectors stay inside this package's
`.review-desk-submissions*` classes, and the original `data-slot` values
come from the composed shared packages. The rules reproduce the original
root column layout with its gap and padding, the title and heading reset,
the group column gap, the unfocused outline of the assigned heading and the
wrapping card container gap. They use only active theme variables, with no
literal color and no global selector.

## Usage

```ts
SubmissionsScreen(h, {
  submissions: model.submissions,
  sessions: model.sessions,
  issues: model.issues,
  labels: {
    title: t("navigation.submissions"),
    unassigned: t("submissions.unassigned"),
    assigned: t("submissions.assigned"),
    empty: t("submissions.empty"),
    dialog: assignDialogLabels
  },
  formatCount,
  formatSent: (submission) => formatWaiting("navigation.submission.sent", submission),
  formatImageAlt: (pageTitle, number) =>
    t("navigation.submission.image", { pageTitle, number }),
  formatAssignPage: (pageTitle) =>
    t("navigation.submission.assignPage", { pageTitle }),
  formatDescription: (pageTitle) =>
    t("navigation.submission.description", { pageTitle }),
  ...(config.select === undefined ? {} : { select: config.select }),
  ...(model.assignmentResult === undefined
    ? {}
    : { result: model.assignmentResult }),
  onEmit: {
    RequestedAssign: ({ attempt, submissionId, assignment }) =>
      Message.RequestedAssign({ attempt, submissionId, assignment })
  }
})
```

The caller supplies the localized fixed labels, the formatted dynamic texts
and the latest assignment result. On `RequestedAssign` the parent calls the
assignment endpoint, returns the outcome with the original attempt, refreshes the submission list and ends any pending state. The
parent's focus handling is the screen's: cancel returns to the card button
and success returns to the assigned group heading.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Run the focused test from this package with
`mise exec -- bun run test`. The tests mount the real screen in a parent
harness and cover the empty groups, grouping and newest-first ordering,
card content and formatted texts, live label and language changes, opening
the dialog, cancel and backdrop focus return, keyboard and mouse choice,
the pending lock with one exact request, success closing the dialog and
focusing the assigned heading with the final-focus marker, failed and
missing results with retained choices, retry and retranslated notices, and
dismissing the success notice. They make no network request and perform no
real assignment.
