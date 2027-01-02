# @easter-review-desk/ui-review-frame

The shared review frame of the web application and the Chrome extension. It
holds the header of a review and the resizable layout around its viewer, side
panel and optional lower marks panel. It replaces the React review frame with
an Effect UI composition over the shared `@easter-review-desk/ui-resizable`,
`@easter-review-desk/ui-scroll-area`, `@easter-review-desk/ui-tooltip`,
`@easter-review-desk/ui-button`, `@easter-review-desk/ui-badge`,
`@easter-review-desk/ui-kbd` and `@easter-review-desk/ui-review-draft`
packages. The package has no copy of its own, no network access, no Chrome
dependency and no runtime. It owns the full-screen state and the queue keys
and reports every screen operation to its parent.

## Files

- `src/status.ts` holds `ReviewQueueEntry`, the fields of a review the frame
  needs, and `waitingNeighbours(reviews, reviewId)`, the pure queue rule. It
  filters the reviews with status `waiting-user`, orders them by `createdAt`
  oldest first, and returns the position, the total and the previous and next
  waiting review ids. A review that is not waiting for the user has index
  `-1`, no previous id and the oldest waiting review as its next id.
- `src/navigation.ts` holds `ReviewNavigation`, the queue navigation of the
  header, and `navigationKeyIntent(payload)`, the pure screen-key rule. `[`
  steps to the previous waiting review, `]` to the next and Escape goes back.
  The rule ignores events already handled, events while a modal is open, keys
  typed into an editable field, repeats and Meta or Control shortcuts; Alt
  passes only with a symbol key. Key names match without regard to case.
- `src/header.ts` holds `ReviewHeader`, the back button, title and badges,
  the full-screen button with its tooltip and the queue navigation, and
  `MaximizedBar`, the title and exit button of the full-screen viewer. It
  draws the Lucide arrow, chevron, maximize and minimize icons with the
  original `data-icon` markers.
- `src/review-frame.ts` is the public entry. It holds the label, layout, popup
  and event schemas, the internal shell component with the full-screen state,
  the focus commands and the document keyboard subscription, and the
  `ReviewFrame` view function that mounts the draft provider around the shell.
- `src/review-frame.css` holds the scoped styles.
- `test/review-frame.test.ts` mounts the real frame in a parent harness and
  checks the rendered DOM, the typed events and the pure rules.

## Public entry

`@easter-review-desk/ui-review-frame/review-frame` exports:

- `ReviewFrame(h, options)`, an `h`-first view function. It returns a child
  that mounts `ReviewDraftProvider` for the displayed review and puts the
  shell and all slots inside it, so content that reads or sends to the draft
  provider compiles without a provider requirement on the caller. A change of
  `review.id` starts a new provider instance and a new draft. The options are:
  - `review` (the domain `Review`) and `reviews` (every review of the desk,
    or at least the wait queue entries as `ReviewQueueEntry`).
  - `wide`: whether the screen has the wide layout. The caller computes it;
    the package has no breakpoint of its own.
  - `layout`: the panel shares and minimums from the caller's configuration.
    `viewerPct`, `viewerMinPct` and `sideMinPx` size the viewer and the side
    panel; `upperPct` and `upperMinPct` size the marks panel and the lower
    marks panel. The web application passes `config.review` and
    `config.nested` here.
  - `labels` (`ReviewFrameLabels`): `back`, `kind`, `status`, `full`,
    `fullHint`, `exit`, `escape`, `queue`, `previous`, `next`, `resize` and
    `resizeMarks`. `kind` and `status` are the already translated kind and
    status of the displayed review.
  - `formatPosition(position, total)` formats the one-based queue position,
    such as `2 / 5`; `formatWaiting(count)` formats the waiting count of a
    review that is not waiting for the user, such as `3 waiting`, without
    markup. The package carries no translations and no number formatting.
  - `children` fills the viewer, `panel` fills the upper side panel, and the
    optional `lowerPanel` fills the lower side panel under the marks panel.
    Each slot is ordinary view content built with the caller's `h`, so the
    caller can replace it freely and its messages belong to the caller.
  - Optional `ownScroll` tells the frame that the viewer fills its height and
    scrolls its own parts, and optional `popup` carries the tooltip's
    `sideOffset` and `alignOffset`.
  - Optional `onEmit` receives the typed `ReviewFrameEvents`.
- `ReviewFrameEvents`: `RequestedOpenReview` with the `reviewId` of the
  previous, next or first waiting review, and `RequestedBack` when the back
  button or Escape outside full screen asks to leave. The frame navigates
  nowhere itself; the parent opens the review or the inbox.
- `ReviewFrameLabels`, `ReviewFrameLayout`, `ReviewFramePopup`,
  `ReviewFrameOptions` and `ReviewQueueEntry`.

## Behaviour

The header draws the back button, the title with its kind, issue, session and
status badges, the full-screen button with the hint tooltip, and the queue
navigation. While the review waits for the user, the navigation has the
previous and next buttons around the formatted position, disabled at the
edges and on a single waiting review. For any other review it shows the
waiting count and a next button that opens the oldest waiting review, or is
disabled when nothing waits.

The title receives focus when the frame mounts and when the displayed review
changes. Entering full screen puts focus on the exit button, and leaving it
with the exit button or Escape returns focus to the full-screen button. The
viewer then covers the window in a fixed layer, the maximized bar shows the
title and the exit button with its Escape hint, and the side panel content is
inert, hidden from assistive technology and invisible. Escape in full screen
restores the viewer and does not ask to leave; outside full screen it emits
`RequestedBack`. The queue keys act wherever focus is, except in editable
fields and under the guards of `navigationKeyIntent`.

The layout is a horizontal `Resizable` group with the viewer and the side
panel, followed by a vertical `Resizable` group in the side panel when
`lowerPanel` is given. Each scroll area uses the shared `ScrollArea`. In the
narrow layout the group stacks the panels in one column and disables the
separators, so they leave the tab order and the panels keep their content
height; the CSS hides the separators and the lower marks panel. In the wide
layout the separators carry the configured percentage and pixel minimums and
the handle grip.

The frame waits for no splash element and touches no document node directly:
the title focus command runs as the shell mounts. The frame provides the
lower panel as a slot instead of a DOM portal target.

## Styles

`@easter-review-desk/ui-review-frame/review-frame.css` holds the shared styles.
The integrator loads it after the active theme and after the stylesheets of
the shared controls it composes; TypeScript sources never import CSS.
Selectors are limited to this package's `.review-desk-review-frame-*` classes
and the `data-slot` and `data-icon` attributes of the shared controls it
composes. They use the active theme's variables, add no literal colours and
use no global selectors. The rules keep the original header wrapping, the
panel shares inline styles overridden in the narrow layout, the full-screen
layer, the invisible side panel and the trimmed button paddings.

## Usage

```ts
ReviewFrame(h, {
  review,
  reviews: state.reviews,
  wide,
  layout: {
    viewerPct: config.review.viewerPct,
    viewerMinPct: config.review.viewerMinPct,
    sideMinPx: config.review.sideMinPx,
    upperPct: config.nested.firstPct,
    upperMinPct: config.nested.minPct
  },
  labels: {
    back: t("review.back"),
    kind: kindLabel(review.kind, t),
    status: statusLabel(review.status, t),
    full: t("review.full"),
    fullHint: t("review.fullHint"),
    exit: t("review.exit"),
    escape: t("key.escape"),
    queue: t("review.queue"),
    previous: t("review.previous"),
    next: t("review.next"),
    resize: t("review.resize"),
    resizeMarks: t("review.resizeMarks")
  },
  formatPosition: (position, total) =>
    t("review.position", { index: position, total }),
  formatWaiting: (count) => waitingText(count),
  popup: config.popup,
  ownScroll,
  children: viewer,
  panel: sidePanel,
  lowerPanel,
  onEmit: {
    RequestedOpenReview: ({ reviewId }) => Message.OpenedReview({ reviewId }),
    RequestedBack: () => Message.RequestedBack()
  }
})
```

`waitingText` builds the `review.waiting` text of the active language with
the formatted count and without the catalogue's `<part>` marker.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost` and `TestHtmlHost` on the real frame and
a parent harness with a draft reader. They cover the header, badges, labels,
slots and draft provider; every queue case, including closed, empty, edge and
single reviews; back and the queue keys with their guards; full screen entry,
focus, hidden side panel and Escape restore; wide and narrow layouts, the
lower panel, the configured percentage and pixel limits and keyboard
resizing; slot replacement, draft reset and focus on a review change; and the
pure queue and key rules. Run the focused test from this package with
`mise exec -- bun run test`.
