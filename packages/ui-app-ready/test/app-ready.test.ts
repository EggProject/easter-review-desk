import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  HtmlScene,
  TestAnimationFrames
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  AppReady,
  AppReadyEvents
} from "../src/app-ready.ts"

const LifecycleMessage = UiSchema.TaggedEnum({
  Toggled: {},
  Ready: {},
  Removed: {},
  Missing: {}
})

const Lifecycle = Html.component({
  name: "AppReadyLifecycleHarness",
  model: Schema.Struct({ show: Schema.Boolean }),
  message: LifecycleMessage,
  events: AppReadyEvents
}).make({
  init: () => ({ show: true }),
  update: {
    Toggled: ($) => $.evolve({ show: !$.model.show }),
    Ready: ($) => $.emit(AppReadyEvents.Ready()),
    Removed: ($) => $.emit(AppReadyEvents.Removed()),
    Missing: ($) => $.emit(AppReadyEvents.Missing())
  },
  view: (h, model) =>
    h.div(
      h.button
        .attr("type", "button")
        .on("click", LifecycleMessage.Toggled())
        .children("Toggle"),
      model.show
        ? AppReady(h, {
            props: { hasSplash: true },
            onEmit: {
              Ready: () => LifecycleMessage.Ready(),
              Removed: () => LifecycleMessage.Removed(),
              Missing: () => LifecycleMessage.Missing()
            }
          })
        : undefined
    )
})

describe("AppReady", () => {
  it.effect("reports Ready only after the second animation frame and then Removed on splash-removed", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(AppReady, { hasSplash: true })

      expect(Locator.elements(scene.root)).toStrictEqual([])
      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.subscriptions()).toHaveLength(2)

      scene.frame(16)
      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.subscriptions()).toHaveLength(2)

      scene.frame(16)
      scene.emitted(AppReadyEvents.Ready())
      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.subscriptions()).toHaveLength(1)

      scene.fireCustomEvent("splash-removed")
      scene.emitted(AppReadyEvents.Removed())
      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.subscriptions()).toStrictEqual([])
    }).pipe(Effect.scoped)
  )

  it.effect("cancels the pending Ready when the splash is removed after the first frame", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(AppReady, { hasSplash: true })

      scene.frame(16)
      expect(scene.current.emitted).toStrictEqual([])

      scene.fireCustomEvent("splash-removed")
      scene.emitted(AppReadyEvents.Removed())
      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.subscriptions()).toStrictEqual([])
    }).pipe(Effect.scoped)
  )

  it.effect("reports Missing at mount without a splash and waits for no frame or removal", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(AppReady, { hasSplash: false })

      expect(Locator.elements(scene.root)).toStrictEqual([])
      expect(scene.current.emitted).toStrictEqual([
        AppReadyEvents.Missing()
      ])
      scene.emitted(AppReadyEvents.Missing())
      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.subscriptions()).toStrictEqual([])
    }).pipe(Effect.scoped)
  )

  it.effect("drops its frame subscription when the host unmounts it before the second frame", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Lifecycle, {})
      const toggle = HtmlLocator.role("button", { name: "Toggle" })

      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(toggle)
      yield* TestAnimationFrames.fire(16)
      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestAnimationFrames.layer))
    )
  )
})
