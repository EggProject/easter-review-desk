# @easter-review-desk/ui-decision-sheet

The details sheet of an archived decision in Effect UI. It replaces the React
`DecisionSheet` and composes the shared `@easter-review-desk/ui-sheet`,
`@easter-review-desk/ui-scroll-area`, `@easter-review-desk/ui-badge`,
`@easter-review-desk/ui-button`, `@easter-review-desk/ui-decision-text`,
`@easter-review-desk/ui-review-decision` and
`@easter-review-desk/ui-archived-thumbnail` packages. The package carries no
translations, starts no network request and reports every request as a typed
event.

## Public entry

`@easter-review-desk/ui-decision-sheet/decision-sheet` exports:

- `DecisionSheetLabels`: `{ title, close, openItem, outcomes }`, where
  `outcomes` is `ReviewOutcomeLabels` from
  `@easter-review-desk/ui-review-decision/review-decision`.
- `DecisionSheetText`: `{ label, notes }`, the already localized choice line
  and decision note lines the caller prepares from the decision.
- `ArchivedThumbnailSvg` is accepted through the optional `svg` prop; the
  caller prepares the object URL for an archived SVG shot.
- `DecisionSheetProps`: `{ open, detail, text, labels, screenshotAlt, svg? }`.
  `detail` is the `DecisionDetail` of the HTTP contract, `open` is owned by
  the parent, and `screenshotAlt` is the localized screenshot label computed
  from the shot width by the caller.
- `DecisionSheetEvents`: `RequestedClose({ reason })`, where `reason` is the
  kit `DialogDismissReason`; `Settled({ open })`; and
  `RequestedOpenReview({ reviewId, decisionId })`.
- `DecisionSheet`, a schema-backed component. The parent stores `open` and
  responds to the events. The component starts no request and opens nothing
  itself.

## Behaviour

The component renders the shared right-side sheet with the title and the
decision id as its description, a corner ghost icon button with the Lucide X
icon (`data-icon="inline-end"`) named by the close label, the shared scroll
area with the secondary outcome badge and the decision label, the decision
notes as `DecisionNotes` paragraphs, the review title and the round question,
the archived thumbnail when the round has a thumbnail shot, and the shared
footer with the Open item button. The closed sheet renders no portal; when
opening, Escape, an outside press, the close button and the footer action all
stay on the kit dialog and shared sheet. Focus returns to the element that was
focused before the sheet opened, which lets the decisions table return focus
to the opened row. A changed `detail`, `text` or `labels` re-renders the sheet
without resetting its open state.

## Styles

`@easter-review-desk/ui-decision-sheet/decision-sheet.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared controls it composes; TypeScript sources never
import CSS. Selectors stay within this package's `.review-desk-decision-sheet*`
classes and use the active theme variables. The rules keep the original header
padding for the corner close button, the detail column spacing and padding,
the wrapping label row, the review title and question typography, the code
font and the close icon size. No literal color and no global selector is
added.

## Usage

```ts
DecisionSheet(h, {
  props: {
    open: model.selection?.open ?? false,
    detail: model.selection.detail,
    text: {
      label: decisionLabel(detail.decision, translate),
      notes: decisionLines(detail.decision, translate)
    },
    labels: {
      title: translate("navigation.decision.title"),
      close: translate("navigation.close"),
      openItem: translate("navigation.decision.openItem"),
      outcomes: {
        accepted: translate("decision.accepted"),
        "accepted-with-changes": translate("decision.changed"),
        rejected: translate("decision.rejected")
      }
    },
    screenshotAlt: screenshotLabel(shot.width),
    svg: preparedSvgFor(shot)
  },
  onEmit: {
    RequestedClose: ({ reason }) =>
      Message.RequestedCloseDecision({ reason }),
    Settled: ({ open }) => Message.SettledDecision({ open }),
    RequestedOpenReview: ({ reviewId, decisionId }) =>
      Message.RequestedOpenReview({ reviewId, decisionId })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component inside a parent
harness. They cover the header and description wiring, the corner close button
and Lucide icon, the outcome badge and decision label, notes, review title and
question, the archived thumbnail with raster and SVG sources, the footer
action, close through the button, an outside press and Escape with focus
return, opening the review without closing, every outcome label, changing
labels, omitted notes and shots, and the typed event constructors. Run the
focused test from this package with `mise exec -- bun run test`.
