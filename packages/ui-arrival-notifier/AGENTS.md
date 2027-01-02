# @easter-review-desk/ui-arrival-notifier

The shared arrival notifier of the web application and the Chrome extension.
It detects reviews that arrived since the previous review list and reports the
new waiting reviews as a typed event. It replaces the effect tracking of the
original React notifier without performing any side effect itself: no browser
notification, no network request, no toast and no navigation live in this
package. It renders no element of its own and carries no translations.

## Public entry

`@easter-review-desk/ui-arrival-notifier/arrival-notifier` exports:

- `ArrivalNotifier`, an `Html.component` that renders no element, whose only
  prop is `reviews`,
  the current review list in display order. Each `ArrivalReview` has the
  review's `id`, `title` and `status`; a full domain review fits the shape.
  On mount the notifier records every id of the initial list without
  reporting anything, as the original notifier marked its first state as
  seen. When the prop changes, every new id is recorded, including reviews of
  other statuses, and only the new reviews with status `waiting-user` are
  reported once, in the order of the list. A review whose status later turns
  to `waiting-user` is not reported again.
- `ArrivalNotifierEvents`: `Arrived` with `arrivals`, an array of
  `{ reviewId, title }` for the waiting reviews that arrived since the
  previous list. The caller creates the system notification for each review,
  reports its outcome, shows the error notification when a report fails,
  shows the arrival notification with the translated title, the review title
  and the Open action, and opens the review through its leave guard when the
  action is pressed.
- `ArrivalNotifierProps`, `ArrivalReview`, `ArrivalItem`,
  `ArrivalNotifierEvents`, `WaitingArrivals`, and the pure
  `observeWaitingArrivals(seen, reviews)` helper: it returns the waiting
  arrivals and the updated seen id list. The helper makes the original rule
  testable without a browser.

The notifier adds no DOM element: its view renders nothing. It holds no
timer, no polling, no storage and no external service.

## Styles

`@easter-review-desk/ui-arrival-notifier/arrival-notifier.css` exists as the
package's stylesheet entry and holds no rules, because the notifier renders no
element. The integrator loads the shared `@easter-review-desk/ui-toast/toast.css`
for the arrival and error notifications; TypeScript sources never import CSS.

## Usage

```ts
ArrivalNotifier(h, {
  props: { reviews: state.reviews },
  onEmit: {
    Arrived: ({ arrivals }) => Message.ArrivedReviews({ arrivals })
  }
})
```

The notifier is mounted as a child like any other component and contributes no
element to the tree.

The parent handles the event as the original React notifier did:

```ts
for (const arrival of arrivals) {
  const review = state.reviews.find(({ id }) => id === arrival.reviewId)
  if (review === undefined) continue
  const outcome = notifyArrival(review)
  reportArrival(outcome).catch((error: unknown) => {
    addToast({ type: "error", title: errorText(error) })
  })
  addToast({
    title: t("navigation.notifications.arrived"),
    description: review.title,
    actionLabel: t("navigation.open"),
    onAction: () => openReview(review.id)
  })
}
```

`notifyArrival`, `reportArrival`, `errorText` and `openReview` stay with the
parent client, so the package has no Chrome dependency and no live
notification of its own. The arrival toast uses the shared
`@easter-review-desk/ui-toast/toast` controls and the client's notification
list.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`Locator` and `TestHost` on the real component inside a parent harness, plus
the pure helper. They cover the initial state never notifying, one event for
newly arrived waiting reviews in list order, non-waiting reviews being
recorded so a later status change does not notify, repeated lists reporting
nothing, and the component adding no element. Run the focused test from this
package with `mise exec -- bun run test`.

## Rules

Follow the root [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the original arrival rule exactly: first state silent, every new id
recorded, only `waiting-user` reported, list order kept. Do not add browser
notifications, network calls, toasts, timers, polling, new dependencies or
built-in copy. The caller owns every side effect and every translation.
