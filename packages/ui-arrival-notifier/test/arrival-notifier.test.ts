import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  ArrivalItem,
  ArrivalNotifier,
  ArrivalNotifierEvents,
  ArrivalReview,
  observeWaitingArrivals
} from "../src/arrival-notifier.ts"

const initialReviews: Array<ArrivalReview> = [
  { id: "r1", title: "First waiting", status: "waiting-user" },
  { id: "r2", title: "Second decided", status: "decided" }
]

const HarnessModel = Schema.Struct({
  reviews: Schema.Array(ArrivalReview)
})
type HarnessModel = typeof HarnessModel.Type

const HarnessMessage = UiSchema.TaggedEnum({
  AddedArrivals: {},
  PromotedFourth: {},
  AddedTwoWaiting: {},
  ChildArrived: { arrivals: Schema.Array(ArrivalItem) }
})

const Harness = Html.component({
  name: "ArrivalNotifierHarness",
  model: HarnessModel,
  message: HarnessMessage,
  events: ArrivalNotifierEvents
}).make({
  init: (): HarnessModel => ({ reviews: initialReviews }),
  update: {
    AddedArrivals: ($) =>
      $.evolve({
        reviews: [
          ...$.model.reviews,
          { id: "r3", title: "Third waiting", status: "waiting-user" },
          { id: "r4", title: "Fourth decided", status: "decided" }
        ]
      }),
    PromotedFourth: ($) =>
      $.evolve({
        reviews: $.model.reviews.map((review) =>
          review.id === "r4"
            ? { ...review, status: "waiting-user" }
            : review
        )
      }),
    AddedTwoWaiting: ($) =>
      $.evolve({
        reviews: [
          ...$.model.reviews,
          { id: "r5", title: "Fifth waiting", status: "waiting-user" },
          { id: "r6", title: "Sixth waiting", status: "waiting-user" }
        ]
      }),
    ChildArrived: ($, { arrivals }) =>
      $.emit(ArrivalNotifierEvents.Arrived({ arrivals }))
  },
  view: (h, model) =>
    h.div.children(
      h.button
        .attr("type", "button")
        .attr("data-role", "add-arrivals")
        .on("click", HarnessMessage.AddedArrivals())
        .children("Add arrivals"),
      h.button
        .attr("type", "button")
        .attr("data-role", "promote-fourth")
        .on("click", HarnessMessage.PromotedFourth())
        .children("Promote fourth"),
      h.button
        .attr("type", "button")
        .attr("data-role", "add-two-waiting")
        .on("click", HarnessMessage.AddedTwoWaiting())
        .children("Add two waiting"),
      h.ul.attr("data-role", "reviews").children(
        model.reviews.map((review) =>
          h.li.key(review.id).children(review.id + " " + review.status)
        )
      ),
      ArrivalNotifier(h, {
        props: { reviews: model.reviews },
        onEmit: {
          Arrived: ({ arrivals }) =>
            HarnessMessage.ChildArrived({ arrivals })
        }
      })
    )
})

const SilentHarness = Html.component({
  name: "SilentArrivalHarness",
  model: HarnessModel,
  message: Schema.Never
}).make({
  init: (): HarnessModel => ({ reviews: initialReviews }),
  update: ($) => $.model,
  view: (h, model) =>
    h.div.children(
      h.p.attr("data-role", "marker").children("marker"),
      ArrivalNotifier(h, {
        props: { reviews: model.reviews },
        onEmit: { Arrived: () => undefined }
      })
    )
})

describe("ArrivalNotifier", () => {
  it.effect(
    "records every new review and reports only waiting arrivals in order",
    () =>
      Effect.sync(() => {
        const initial = observeWaitingArrivals([], [
          { id: "a", title: "A", status: "waiting-user" },
          { id: "b", title: "B", status: "decided" }
        ])
        expect(initial.arrivals).toStrictEqual([
          { id: "a", title: "A", status: "waiting-user" }
        ])
        expect(initial.seen).toStrictEqual(["a", "b"])

        const promoted = observeWaitingArrivals(initial.seen, [
          { id: "a", title: "A", status: "waiting-user" },
          { id: "b", title: "B", status: "waiting-user" }
        ])
        expect(promoted.arrivals).toStrictEqual([])
        expect(promoted.seen).toStrictEqual(["a", "b"])

        const more = observeWaitingArrivals(promoted.seen, [
          { id: "c", title: "C", status: "waiting-user" },
          { id: "d", title: "D", status: "in-progress" },
          { id: "e", title: "E", status: "waiting-user" }
        ])
        expect(more.arrivals).toStrictEqual([
          { id: "c", title: "C", status: "waiting-user" },
          { id: "e", title: "E", status: "waiting-user" }
        ])
        expect(more.seen).toStrictEqual(["a", "b", "c", "d", "e"])
      })
  )

  it.effect(
    "reports the initial list silently and new waiting reviews once in order",
    () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Harness, {})
        yield* play.expect(Locator.text("r1 waiting-user")).toExist()
        yield* play.expect(Locator.text("r2 decided")).toExist()
        expect(play.root.emitted).toStrictEqual([])

        yield* play.click(Locator.attr("data-role", "add-arrivals"))
        yield* play.expect(Locator.text("r3 waiting-user")).toExist()
        yield* play.expect(Locator.text("r4 decided")).toExist()
        expect(play.root.emitted).toStrictEqual([
          ArrivalNotifierEvents.Arrived({
            arrivals: [{ reviewId: "r3", title: "Third waiting" }]
          })
        ])

        yield* play.click(Locator.attr("data-role", "promote-fourth"))
        yield* play.expect(Locator.text("r4 waiting-user")).toExist()
        expect(play.root.emitted).toStrictEqual([
          ArrivalNotifierEvents.Arrived({
            arrivals: [{ reviewId: "r3", title: "Third waiting" }]
          })
        ])

        yield* play.click(Locator.attr("data-role", "add-two-waiting"))
        yield* play.expect(Locator.text("r5 waiting-user")).toExist()
        yield* play.expect(Locator.text("r6 waiting-user")).toExist()
        expect(play.root.emitted).toStrictEqual([
          ArrivalNotifierEvents.Arrived({
            arrivals: [{ reviewId: "r3", title: "Third waiting" }]
          }),
          ArrivalNotifierEvents.Arrived({
            arrivals: [
              { reviewId: "r5", title: "Fifth waiting" },
              { reviewId: "r6", title: "Sixth waiting" }
            ]
          })
        ])
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders no element of its own", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SilentHarness, {})
      yield* play.expect(Locator.attr("data-role", "marker")).toExist()
      yield* play.expect(Locator.tag("div")).toHaveCount(1)
      yield* play
        .expect(Locator.attr("data-slot", "arrival-notifier"))
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
