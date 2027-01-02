# @easter-review-desk/ui-submission-card

One submission card in Effect UI: its page title, URL, sent line, every mark
picture with its outline and note, and its assignment state or assign
action. It composes the shared `Card`, `Badge` and `Button` controls and
reproduces the original React submission card. The package carries no
translations, starts no request, has no Chrome dependency, network access
or runtime, and reports the assign press to its parent as a typed event.

## Files

- `src/submission-card.ts` is the public entry: the label, prop and event
  schemas, and the `SubmissionCard` component.
- `src/submission-card.css` holds the scoped styles.
- `test/submission-card.test.ts` renders the real card through `HtmlScene`
  and `HtmlPlay` and checks its content, geometry, badge or button footer,
  emitted event and live label changes.

## Public entry

`@easter-review-desk/ui-submission-card/submission-card` exports:

- `SubmissionCardLabels`: `{ sent, assign, assignPage, images }`. `sent` is
  the formatted sent line, `assign` the button text, `assignPage` the
  button's accessible name and `images` the alternative texts, one per mark
  in order.
- `SubmissionCardProps`: `{ submission, labels }`, where `submission` is the
  domain `Submission`.
- `SubmissionCardEvents`, a tagged enum with
  `RequestedAssign({ submissionId })`.
- `SubmissionCard(h, { props, onEmit? })`, the component.

## Behaviour

The root is the shared `Card` with the package root class and a sizing class
chosen from the mark count: one mark uses the single-mark basis and more
than one mark uses the wider multiple-mark basis. The header renders the
page title, the page URL and the formatted sent line with the original
`data-slot` parts and wrapping rules.

The content renders one `figure` per mark. Each figure holds a picture
wrapper with the image, whose `src`, `width`, `height` and `alt` come from
the mark and `labels.images` by index (an omitted alternative text becomes
the empty string), and an absolutely positioned outline. The outline is
`aria-hidden` and `pointer-events: none`; its inline left, top, width and
height are the mark picture's `x`, `y`, `w` and `h` fractions as
percentages, and its border color is the active `--mark-<color>` variable
for the configured `defaultMarkColor` from
`@easter-review-desk/review-state/lib/mark-colors`. The figcaption holds
the mark note.

The footer checks the submission assignment state with `isAssigned` from
`@easter-review-desk/review-state/lib/submission-view`. An assigned
submission shows a secondary badge for `sessionId`, then a secondary badge
for `issueKey`, skipping an absent field. An unassigned submission shows
the shared `Button` with `aria-haspopup="dialog"`, the `assignPage`
accessible name, the `assign` text and the shared button slot. Pressing it
emits `RequestedAssign` with the submission id; the parent opens the assign
dialog and performs the assignment. The card never changes a submission.

## Styles

`@easter-review-desk/ui-submission-card/submission-card.css` holds the
scoped styles. The integrator loads it after the active theme and after the
stylesheets of the shared card, badge and button packages; TypeScript
sources never import CSS. Selectors stay inside this package's
`.review-desk-submission-card*` classes, and the original `data-slot`
values are preserved. The rules reproduce the original card minimum width,
flex grow and basis, ring and shadow, title and URL wrapping, wrapping
content with its gap, figure basis and maximum width with its gap, rounded
bordered picture wrapper, block image, absolute outline border and wrapped
note, and the wrapping footer gap. They use only active theme variables,
with no literal color and no global selector.

## Usage

```ts
SubmissionCard(h, {
  props: {
    submission: item,
    labels: {
      sent: formatSent(item),
      assign: labels.assign,
      assignPage: formatAssignPage(item.pageTitle),
      images: item.marks.map((_, index) =>
        formatImageAlt(item.pageTitle, index + 1)
      )
    }
  },
  onEmit: {
    RequestedAssign: ({ submissionId }) =>
      Message.RequestedOpenAssignDialog({ submissionId })
  }
})
```

The caller supplies every localized string, including the formatted sent
line and one image alternative text per mark, and listens for
`RequestedAssign`. The mark frame color comes from the configured default
mark color, not from a prop, as in the original card.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Run the focused test from this package with
`mise exec -- bun run test`. The tests render the real component and cover
multiple marks with frames, notes and image alternatives, single-mark
geometry and default mark color, the multiple sizing class, the assign
button event, live label updates, both assigned badges in order,
session-only and issue-only assignments, and an assignment without marks.
They make no network request and perform no real assignment.
