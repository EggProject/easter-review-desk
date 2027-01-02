import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  HtmlScene,
  TestAnimationFrames,
  TestGlobalEvents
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

const RestoreRoute = Route.union({
  Ready: Route.make("/ready"),
  Other: Route.make("/other")
})

const RestoreMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: RestoreRoute },
  Ready: {},
  Removed: {},
  Missing: {}
})

const RestoreHarness = Html.component({
  name: "AppReadyRestoreHarness",
  props: Schema.Struct({ route: RestoreRoute }),
  model: Schema.Struct({ route: RestoreRoute }),
  message: RestoreMessage,
  events: AppReadyEvents
}).make({
  init: ($) => ({ route: $.props.route }),
  update: ($, message) => {
    switch (message._tag) {
      case "ChangedRoute":
        return $.evolve({ route: message.route })
      case "Ready":
        return $.emit(AppReadyEvents.Ready())
      case "Removed":
        return $.emit(AppReadyEvents.Removed())
      case "Missing":
        return $.emit(AppReadyEvents.Missing())
    }
  },
  subscriptions: ({ model }) => [
    Router.subscription(RestoreRoute, model.route, (route) =>
      RestoreMessage.ChangedRoute({ route })
    )
  ],
  view: (h, model) =>
    model.route._tag === "Ready"
      ? AppReady(h, {
          props: { hasSplash: true },
          onEmit: {
            Ready: () => RestoreMessage.Ready(),
            Removed: () => RestoreMessage.Removed(),
            Missing: () => RestoreMessage.Missing()
          }
        })
      : h.p("Other page")
})

const restoreLayer = (history: ReturnType<typeof Router.memoryHistory>) =>
  Layer.mergeAll(
    Router.memory({ routes: RestoreRoute, history }),
    TestAnimationFrames.layer,
    TestGlobalEvents.layer
  ).pipe(Layer.provideMerge(TestHost.layer()))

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

  it.effect("starts again after Back when the splash was signalled before leaving", () => {
    const history = Router.memoryHistory("/ready")
    return Effect.gen(function*() {
      const router = yield* Router.Router
      const play = yield* HtmlPlay.make(RestoreHarness, {
        route: RestoreRoute.Ready()
      })

      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([AppReadyEvents.Ready()])

      yield* router.push(RestoreRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()

      yield* router.back
      yield* play.expect(Locator.text("Other page")).toBeAbsent()

      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        AppReadyEvents.Ready(),
        AppReadyEvents.Ready()
      ])
    }).pipe(Effect.scoped, Effect.provide(restoreLayer(history)))
  })

  it.effect("starts again after Back when the splash was removed before leaving", () => {
    const history = Router.memoryHistory("/ready")
    return Effect.gen(function*() {
      const router = yield* Router.Router
      const play = yield* HtmlPlay.make(RestoreHarness, {
        route: RestoreRoute.Ready()
      })

      yield* TestGlobalEvents.fireCustomEvent("splash-removed")
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([AppReadyEvents.Removed()])

      yield* router.push(RestoreRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()

      yield* router.back
      yield* play.expect(Locator.text("Other page")).toBeAbsent()

      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      yield* TestAnimationFrames.fire(16)
      yield* TestHost.settle
      expect(play.root.emitted).toStrictEqual([
        AppReadyEvents.Removed(),
        AppReadyEvents.Ready()
      ])
    }).pipe(Effect.scoped, Effect.provide(restoreLayer(history)))
  })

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
