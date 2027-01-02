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
  The rule ignores events already prevented, events while a modal is open, keys
  typed into an editable field, repeats and Meta or Control shortcuts; Alt
  passes only with a symbol key. Key names match without regard to case.
- `src/header.ts` holds `ReviewHeader`, the back button, title and badges,
  the full-screen button with its tooltip and the queue navigation, and
  `MaximizedBar`, the title and exit button of the full-screen viewer. It
  draws the Lucide arrow, chevron, maximize and minimize icons with the
  original `data-icon` markers.
- `src/review-frame.ts` is the public entry. It holds the label, layout, popup,
  event and shared-state schemas, the headless `ReviewFrameStateProvider`, the
  internal shell component with the focus commands and the window keyboard
  subscription, and the `ReviewFrame` view function that mounts the draft
  provider and the state provider around the shell.
- `src/review-frame.css` holds the scoped styles.
- `test/review-frame.test.ts` mounts the real frame in a parent harness and
  checks the rendered DOM, the typed events, the shared state, the focus and
  the pure rules.

## Public entry

`@easter-review-desk/ui-review-frame/review-frame` exports:

- `ReviewFrame(h, options)`, an `h`-first view function. It returns a child
  that mounts `ReviewFrameStateProvider` and `ReviewDraftProvider` for the
  displayed review around the shell and all slots, so content that reads or
  sends to either provider, or cancels Escape before the frame, compiles
  without a provider requirement on the caller. A change of review ID or
  round number starts a new draft and leaves full screen.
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
    optional `lowerPanel` fills the lower marks panel in the wide layout and
    the content under the viewer in the narrow layout. Each slot is ordinary
    view content built with the caller's `h`, so the caller can replace it
    freely and its messages belong to the caller.
  - Optional `focusReady` tells the frame whether it may focus its title. It
    defaults to `true`: without a boot splash the title is focused on mount.
    A client with a boot splash passes `false` while the splash is shown and
    switches to `true` once the splash is removed; the title is focused when
    it becomes ready, when the displayed review changes while ready, and on a
    full-screen exit or entry as described below.
  - Optional `ownScroll` tells the frame that the viewer fills its height and
    scrolls its own parts, and optional `popup` carries the tooltip's
    `sideOffset` and `alignOffset`.
  - Optional `onEmit` receives the typed `ReviewFrameEvents`.
- `ReviewFrameEvents`: `RequestedOpenReview` with the `reviewId` of the
  previous, next or first waiting review, and `RequestedBack` when the back
  button or Escape outside full screen asks to leave. The frame navigates
  nowhere itself; the parent opens the review or the inbox.
- `ReviewFrameState`: `{ maximized }`, the shared value of the frame's state
  provider.
- `ReviewFrameStateProvider`: headless provider of `ReviewFrameState` around
  the shell and all slots. Slot content reads it with `useMaximized` when its
  component declares `reads: { reviewFrame: ReviewFrameStateProvider }`. A
  reader can send `ReviewFrameStateMessage.ChangedMaximized({ maximized })`
  with `$.send`; the frame sends the same message when the user enters or
  leaves full screen.
- `ReviewFrameStateMessage`: `ChangedMaximized({ maximized })`. `useMaximized(h)`
  returns whether the viewer is in full screen.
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

The title receives focus on mount when `focusReady` is not `false`, when
`focusReady` changes from `false` to `true`, and when the displayed review
changes while ready. While `focusReady` is `false` the frame leaves focus
alone, so a boot splash that makes the rest of the document inert does not
lose the focus request. Entering full screen puts focus on the exit button,
and leaving it with the exit button or Escape returns focus to the full-screen
button. The viewer then covers the window in a fixed layer, the maximized bar
shows the title and the exit button with its Escape hint, and the side panel
content is inert, hidden from assistive technology and invisible. Escape in
full screen restores the viewer and does not ask to leave; outside full screen
it emits `RequestedBack`. The shared state provider reports every full-screen
entry and exit to the slot content through `useMaximized`, and a review change
resets it to `false`.

The frame listens on the window after the element and document handlers.
An editor or a list can cancel Escape before it reaches the frame. The
maximize hint has one exception. When the keyboard focus stays on a decision
option, Escape closes that hint and also requests Back. The frame checks the
hint's events and the option group's focus separately. A modal, an editable
field or a repeated key still blocks navigation.

The outer resizable group places the viewer beside the side panel on wide
screens. With a lower panel, the side panel holds a vertical group with two
scroll areas. In the narrow layout the outer group stacks the viewer above
the side panel. Its separator is disabled and hidden. The same vertical
group keeps the upper panel mounted in both layouts so the active tab and
draft survive resizing. In the narrow layout the lower panel follows the
image inside the viewer's scroll area, including in full screen.

The frame waits for no splash element and touches no document node directly:
the title focus command runs when the frame is ready and the caller supplies
that signal as `focusReady`. The frame provides the lower panel as a slot
instead of a DOM portal target.

## Styles

`@easter-review-desk/ui-review-frame/review-frame.css` holds the shared styles.
The integrator loads it after the active theme and after the stylesheets of
the shared controls it composes; TypeScript sources never import CSS.
Selectors are limited to this package's `.review-desk-review-frame-*` classes
and the `data-slot` and `data-icon` attributes of the shared controls it
composes. They use the active theme's variables, add no literal colours and
use no global selectors. The rules keep the original header wrapping, the
panel shares inline styles overridden in the narrow layout, the full-screen
layer, the invisible side panel and the trimmed button paddings. The narrow
lower panel keeps its `1rem` content padding and does not shrink as a flex
item.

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
  focusReady: !splashVisible,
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

Slot content that follows full screen declares the provider in its `reads`:

```ts
const MaximizedAwareViewer = Html.component({
  name: "MaximizedAwareViewer",
  model: Schema.Null,
  message: Schema.Never,
  reads: { reviewFrame: ReviewFrameStateProvider }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.children(
      useMaximized(h) ? maximizedViewer(h) : regularViewer(h)
    )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost`, `TestHtmlHost` and `TestGlobalEvents` on
the real frame and a parent harness with a draft reader, a maximized-state
reader, an embedded list-slot layer with a document keydown subscription and
the shared `Tooltip`. They cover the header, badges, labels, slots and draft
provider; every queue case, including closed, empty, edge and single reviews;
back and the queue keys on the window with their guards; full screen entry,
focus, shared state in both directions, hidden side panel and Escape restore;
wide and narrow layouts, the lower panel, the narrow lower content under the
viewer without a marks separator, the configured percentage and pixel limits
and keyboard resizing; slot replacement, draft reset and focus on a review
change; deferred title focus with `focusReady`; an inner document Escape
listener cancelling Escape before the frame while the embedded shared
`Tooltip` is open; and the pure queue and key rules. Run the focused test from
this package with `mise exec -- bun run test`.
