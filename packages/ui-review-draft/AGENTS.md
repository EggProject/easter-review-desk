# @easter-review-desk/ui-review-draft

The shared draft state of the decision panel: the option a reviewer picked for
the review currently on screen. The provider is headless and renders no
element of its own.

## Public entry

`@easter-review-desk/ui-review-draft/review-draft` exports:

- `ReviewDraftProvider`, a headless provider with an optional controlled
  `optionId` prop. Its shared `ReviewDraftState` holds the selected
  `optionId` and whether the decision group has focus (`optionFocused`).
  With `optionId` given, the parent supplies the selected option. Otherwise
  the provider keeps the selection in its model. Selecting the option that
  is already selected or clearing an empty selection reports nothing. Mount it
  inside a component view:
  `ReviewDraftProvider(h, { props, onEmit, view: () => content })`. The `view`
  closure receives the empty parts object because the provider draws nothing.
- `ReviewDraftProviderProps`, `ReviewDraftState`.
- `ReviewDraftProviderEvents`: `ChangedOption`, with `optionId` set to the new
  id or `null`. The parent receives it from `onEmit`, so a controlled parent
  can store the option and pass it back as `optionId`.
- `ReviewDraftProviderMessage` includes `SelectedOption` (`{ optionId }`),
  `ClearedOption` and `ChangedOptionFocus` (`{ focused }`). A reader sends them with
  `$.send(ReviewDraftProvider, message)` from its update.
- `useReviewDraft(h)`: a reader helper for a component whose definition
  declares `reads: { reviewDraft: ReviewDraftProvider }`; it returns the
  shared `ReviewDraftState`.

The provider has no storage, no network access and no timers, and it restores
no draft after Back.

## Styles

`@easter-review-desk/ui-review-draft/review-draft.css` exists as the package's
stylesheet entry and holds no rules, because the provider renders no element.
TypeScript sources never import CSS.

## Usage

```ts
const ChosenOption = Html.component({
  name: "ChosenOption",
  model: Schema.Null,
  message: Schema.Never,
  reads: { reviewDraft: ReviewDraftProvider }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.output(useReviewDraft(h).optionId ?? "")
})

const Panel = Html.component({
  name: "Panel",
  props: ReviewDraftProviderProps,
  model: Schema.Null,
  message: PanelMessage,
  events: ReviewDraftProviderEvents
}).make({
  init: () => null,
  update: {
    ChangedDraftOption: ($, { optionId }) =>
      $.emit(ReviewDraftProviderEvents.ChangedOption({ optionId }))
  },
  view: (h) =>
    ReviewDraftProvider(h, {
      props: {
        ...(h.props.optionId === undefined
          ? {}
          : { optionId: h.props.optionId })
      },
      onEmit: {
        ChangedOption: ({ optionId }) =>
          PanelMessage.ChangedDraftOption({ optionId })
      },
      view: () => h.div(ChosenOption(h, {}))
    })
})
```

A reader that changes the option sends
`ReviewDraftProviderMessage.SelectedOption({ optionId })` or `ClearedOption()`
with `$.send` from its update.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real provider and a reader
component. They cover the uncontrolled and controlled selection, clearing,
repeated picks, the reported events and that the provider adds no element. Run
the focused test from this package with `mise exec -- bun run test`.
