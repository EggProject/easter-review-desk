import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

/**
 * The review fields the arrival notifier observes: its id, title and current
 * status. A full review of the caller may carry more fields.
 */
export const ArrivalReview = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.String,
  status: Schema.String
})
export type ArrivalReview = typeof ArrivalReview.Type

/**
 * One newly arrived waiting review reported to the parent.
 */
export const ArrivalItem = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  title: Schema.String
})
export type ArrivalItem = typeof ArrivalItem.Type

export const ArrivalNotifierProps = Schema.Struct({
  reviews: Schema.Array(ArrivalReview)
})
export type ArrivalNotifierProps = typeof ArrivalNotifierProps.Type

/**
 * The typed event of the notifier: the waiting reviews that arrived since the
 * previous review list, in the order of that list. The parent creates the
 * system notification, reports its outcome, shows the arrival notification
 * and opens the review when its action is pressed.
 */
export const ArrivalNotifierEvents = UiSchema.TaggedEnum({
  Arrived: { arrivals: Schema.Array(ArrivalItem) }
})
export type ArrivalNotifierEvents = typeof ArrivalNotifierEvents.Type

export interface WaitingArrivals {
  readonly arrivals: ReadonlyArray<ArrivalReview>
  readonly seen: ReadonlyArray<string>
}

/**
 * The pure arrival rule of the original notifier. Every review id not yet in
 * `seen` is recorded, including reviews of other statuses, so a later status
 * change alone does not notify. Only a newly seen review with status
 * `waiting-user` is returned, in the order of `reviews`.
 */
export const observeWaitingArrivals = (
  seen: ReadonlyArray<string>,
  reviews: ReadonlyArray<ArrivalReview>
): WaitingArrivals => {
  const known = new Set(seen)
  const arrivals: Array<ArrivalReview> = []
  for (const review of reviews) {
    if (known.has(review.id)) continue
    known.add(review.id)
    if (review.status === "waiting-user") arrivals.push(review)
  }
  return { arrivals, seen: Array.from(known) }
}

const ArrivalNotifierMessage = UiSchema.TaggedEnum({
  ReviewsObserved: { reviews: Schema.Array(ArrivalReview) }
})

const ArrivalNotifierModel = Schema.Struct({
  seen: Schema.Array(Schema.String)
})

/**
 * The arrival notifier of Review Desk. It is headless and renders no element.
 * On mount it records the reviews it was given without reporting them. When
 * the review list changes it reports each newly seen waiting review once as
 * `Arrived`, in list order, and records every new review id. The package
 * performs no browser notification, no request, no toast and no navigation:
 * the parent owns those boundaries and handles the typed event.
 */
export const ArrivalNotifier = Html.component({
  name: "ArrivalNotifier",
  props: ArrivalNotifierProps,
  model: ArrivalNotifierModel,
  message: ArrivalNotifierMessage,
  events: ArrivalNotifierEvents,
  restore: false
}).make({
  init: ($) => ({ seen: $.props.reviews.map(({ id }) => id) }),
  onPropsChange: (props, previous) =>
    props.reviews === previous.reviews
      ? undefined
      : ArrivalNotifierMessage.ReviewsObserved({ reviews: props.reviews }),
  update: {
    ReviewsObserved: ($, { reviews }) => {
      const observed = observeWaitingArrivals($.model.seen, reviews)
      const step = $.evolve({ seen: [...observed.seen] })
      if (observed.arrivals.length === 0) return step
      return step.emit(
        ArrivalNotifierEvents.Arrived({
          arrivals: observed.arrivals.map(({ id, title }) => ({
            reviewId: id,
            title
          }))
        })
      )
    }
  },
  view: (h) => h.text("")
})
