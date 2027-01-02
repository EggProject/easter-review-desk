# @easter-review-desk/ui-assign-dialog

The dialog that assigns one submission to a session, an issue or both in
Effect UI. It composes the shared `Dialog`, `Field`, `Select`, `Button` and
`Toast` controls into the original React assign dialog. The package carries
no translations, starts no request, performs no assignment and has no
Chrome dependency, network access or runtime of its own. The parent supplies
every label and the latest assignment result, and receives each request as a
typed event.

## Files

- `src/assign-dialog.ts` is the public entry: the target, outcome, result,
  label, select and prop schemas, the event schema, the internal stateful
  `AssignDialog` component and the exported popup id.
- `src/assign-dialog.css` holds the scoped styles.
- `test/assign-dialog.test.ts` mounts the real dialog through `HtmlScene`,
  `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` and checks the dialog
  content, choice encoding, keyboard selection, pending lock, result
  handling, notices, cancel and label changes.

## Public entry

`@easter-review-desk/ui-assign-dialog/assign-dialog` exports:

- `AssignDialogPopupId`, the popup id `"review-desk-assign-dialog"`. The
  screen marks the element that takes focus after a successful assignment
  with this value in `data-final-focus`.
- `AssignmentTarget`: optional `sessionId` and `issueKey`, both non-empty
  strings. An omitted field stays absent, so a session-only or issue-only
  target carries only the chosen field.
- `AssignmentOutcome`, a tagged enum with `Assigned({ sessionId?,
  issueKey? })`, `Missing()` and `Failed()`.
- `AssignmentResult` carries `{ attempt, submissionId, outcome }`. Return both
  identifiers from the request even when two replies arrive out of order.
- `AssignDialogToastLabels`: `{ region, info, error, close }`;
  `AssignDialogLabels`: `{ title, session, issue, unset, cancel, assign,
  assigned, missing, failed, toast }`.
- `AssignDialogSelect`: optional shared select settings `{ sideOffset?,
  alignOffset?, alignItemWithTrigger? }` from the caller's configuration.
- `AssignDialogProps`: `{ open, submission?, description?, sessions, issues,
  labels, select?, result?, notificationsKeyCode? }`. The description is supplied separately
  because it contains the submission's page title.
- `AssignDialogEvents`, a tagged enum with
  `RequestedAssign({ attempt, submissionId, assignment })` and `Closed({ assigned })`.
- `AssignDialog`, the stateful component. The parent passes `props` and an
  optional typed `onEmit`.

## Behaviour

The dialog renders only when a submission is supplied. Its header contains
the title and the formatted description; there is no header close button, as
in the original dialog. The two fields are the session and issue selects,
labelled by their `field-label` elements and tied to the trigger ids
`assign-dialog-session` and `assign-dialog-issue`. Each select offers the
unset choice first with the encoded value `"none"`, then one choice per
offered identifier with the value `"id:" + identifier`. A real identifier
named `"none"` is therefore a distinct choice from unset. Picking unset
clears only that field. The footer holds the outline Cancel button and the
default Assign button. Assign is disabled until at least one target is
chosen, and both buttons and both selects are disabled while a request is
pending.

Clicking Assign locks the controls, closes any open select and emits
`RequestedAssign` once with an attempt number, the submission id and the chosen target.
While pending, further presses, Cancel, backdrop presses and Escape are
ignored. The parent performs the assignment and returns the answer in `result`.

Every reply produces a notice. Only a reply with the pending submission id
and attempt may release the lock. A matching success closes the dialog
with `Closed({ assigned: true })`. A failure keeps the chosen targets
available for a retry. The notice follows the current language and stays
inside the popup while it is open. It expires after four seconds of
visible reading time. Hover, keyboard focus and a hidden tab pause the
countdown. The configured notifications key focuses the notices, where
Escape dismisses them. Cancel, a backdrop press and Escape in the form
emit `Closed({ assigned: false })` when the form is unlocked.

Opening a dialog for another submission or reopening it clears the chosen
targets, the open select, the pending lock and the final-focus marker. Label
changes alone keep the open select, chosen targets and notices.

The dialog has the fixed id `AssignDialogPopupId`. The shared `Dialog`
restores focus to the opener after cancel and after backdrop or Escape
close; after a successful assignment, the screen marks its assigned group
heading with `data-final-focus` set to this popup id so focus returns there.

## Styles

`@easter-review-desk/ui-assign-dialog/assign-dialog.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared dialog, field, select, button and toast packages;
TypeScript sources never import CSS. Selectors stay inside this package's
`.review-desk-assign-dialog*` classes, and the original `data-slot` values
are preserved. The rules reproduce the original fixed overlay, centered
viewport, popover surface, corner radius, typography, small-screen width,
mobile-first footer ordering and border-top footer background, using only
the active theme variables. No literal color and no global selector is
added.

## Usage

```ts
AssignDialog(h, {
  props: {
    open: model.dialog !== null,
    ...(model.dialog === null
      ? {}
      : {
          submission: model.dialog.submission,
          description: formatDescription(model.dialog.submission.pageTitle)
        }),
    sessions: model.sessions,
    issues: model.issues,
    labels: dialogLabels,
    ...(config.select === undefined ? {} : { select: config.select }),
    ...(model.assignmentResult === undefined
      ? {}
      : { result: model.assignmentResult })
  },
  onEmit: {
    RequestedAssign: ({ attempt, submissionId, assignment }) =>
      Message.RequestedAssign({ attempt, submissionId, assignment }),
    Closed: ({ assigned }) => Message.ClosedAssignDialog({ assigned })
  }
})
```

The parent calls its assignment endpoint for each `RequestedAssign`, keeps
the response outcome, and returns that request's `attempt` and
`submissionId` with the outcome. The parent's success path closes the dialog on
`Closed({ assigned: true })`, updates the submission and returns focus to
its opener or assigned heading; the dialog itself never performs the
request or changes a submission.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Run the focused test from this package with
`mise exec -- bun run test`. The tests mount the real component and cover
the open dialog content, choice encoding including a real `none` target,
mouse and keyboard selection, the pending lock and single exact event,
success, missing and failed results, notice retranslation and dismissal,
cancel and backdrop close, and state retention or reset across label and
submission changes. They make no network request and perform no real
assignment.
