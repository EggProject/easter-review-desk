import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  ReviewDraftProvider,
  ReviewDraftProviderEvents,
  ReviewDraftProviderMessage,
  useReviewDraft
} from "../src/review-draft.ts"

const ReaderMessage = UiSchema.TaggedEnum({
  SelectedFirst: {},
  SelectedSecond: {},
  Cleared: {}
})

const Reader = Html.component({
  name: "ReviewDraftReader",
  model: Schema.Null,
  message: ReaderMessage,
  reads: { reviewDraft: ReviewDraftProvider }
}).make({
  init: () => null,
  update: {
    SelectedFirst: ($) =>
      $.send(
        ReviewDraftProvider,
        ReviewDraftProviderMessage.SelectedOption({ optionId: "first" })
      ),
    SelectedSecond: ($) =>
      $.send(
        ReviewDraftProvider,
        ReviewDraftProviderMessage.SelectedOption({ optionId: "second" })
      ),
    Cleared: ($) =>
      $.send(ReviewDraftProvider, ReviewDraftProviderMessage.ClearedOption())
  },
  view: (h) => {
    const draft = useReviewDraft(h)
    return h.div(
      h.button
        .attr("type", "button")
        .on("click", ReaderMessage.SelectedFirst())
        .children("Pick first"),
      h.button
        .attr("type", "button")
        .on("click", ReaderMessage.SelectedSecond())
        .children("Pick second"),
      h.button
        .attr("type", "button")
        .on("click", ReaderMessage.Cleared())
        .children("Clear"),
      h.output.children(draft.optionId ?? "none")
    )
  }
})

const HarnessProps = Schema.Struct({
  optionId: Schema.optional(Schema.NullOr(Schema.String))
})

const HarnessMessage = UiSchema.TaggedEnum({
  ChangedDraftOption: { optionId: Schema.NullOr(Schema.String) }
})

const HarnessEvents = UiSchema.TaggedEnum({
  ChangedOption: { optionId: Schema.NullOr(Schema.String) }
})

const Harness = Html.component({
  name: "ReviewDraftHarness",
  props: HarnessProps,
  model: Schema.Null,
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: () => null,
  update: {
    ChangedDraftOption: ($, { optionId }) =>
      $.emit(HarnessEvents.ChangedOption({ optionId }))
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
          HarnessMessage.ChangedDraftOption({ optionId })
      },
      view: () => Reader(h, {})
    })
})

const pickFirst = HtmlLocator.role("button", { name: "Pick first" })
const pickSecond = HtmlLocator.role("button", { name: "Pick second" })
const clear = HtmlLocator.role("button", { name: "Clear" })
const output = Locator.tag("output")

describe("ReviewDraftProvider", () => {
  it.effect("keeps the picked option in the provider, reports changes once and draws no element", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})

      yield* play.expect(output).toHaveText("none")
      yield* play.expect(Locator.tag("div")).toHaveCount(1)

      yield* play.click(pickFirst)
      yield* play.expect(output).toHaveText("first")

      yield* play.click(pickFirst)
      yield* play.expect(output).toHaveText("first")

      yield* play.click(pickSecond)
      yield* play.expect(output).toHaveText("second")

      yield* play.click(clear)
      yield* play.expect(output).toHaveText("none")

      yield* play.click(clear)
      yield* play.expect(output).toHaveText("none")

      expect(play.root.emitted).toStrictEqual([
        ReviewDraftProviderEvents.ChangedOption({ optionId: "first" }),
        ReviewDraftProviderEvents.ChangedOption({ optionId: "second" }),
        ReviewDraftProviderEvents.ChangedOption({ optionId: null })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reads the option from the controlled prop and reports the requested option", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { optionId: "second" })

      yield* play.expect(output).toHaveText("second")

      yield* play.click(pickFirst)
      yield* play.expect(output).toHaveText("second")

      yield* play.click(clear)
      yield* play.expect(output).toHaveText("second")

      expect(play.root.emitted).toStrictEqual([
        ReviewDraftProviderEvents.ChangedOption({ optionId: "first" }),
        ReviewDraftProviderEvents.ChangedOption({ optionId: null })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("treats a controlled null option as no selection and still reports a pick", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { optionId: null })

      yield* play.expect(output).toHaveText("none")

      yield* play.click(pickFirst)
      yield* play.expect(output).toHaveText("none")

      expect(play.root.emitted).toStrictEqual([
        ReviewDraftProviderEvents.ChangedOption({ optionId: "first" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("ignores clearing when the controlled prop already has no option", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { optionId: null })

      yield* play.click(clear)
      yield* play.expect(output).toHaveText("none")

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
