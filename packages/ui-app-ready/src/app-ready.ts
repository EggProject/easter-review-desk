import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"

const READY_FRAMES = 2
const SPLASH_REMOVED_EVENT = "splash-removed"

/**
 * The props of the readiness component. The host passes whether the document
 * contains the splash element when the component first renders. The
 * component itself never reads the document.
 */
export const AppReadyProps = Schema.Struct({
  hasSplash: Schema.Boolean
})
export type AppReadyProps = typeof AppReadyProps.Type

/**
 * What the readiness model reports to its host. `Ready` asks the host to
 * dispatch the `app-ready` event on the splash after two animation frames.
 * `Removed` reports that the splash dispatched `splash-removed`; a removal
 * before the second frame cancels the pending ready signal. `Missing` reports
 * that there was no splash at mount, so no ready signal is ever sent.
 */
export const AppReadyEvents = UiSchema.TaggedEnum({
  Ready: {},
  Removed: {},
  Missing: {}
})
export type AppReadyEvents = typeof AppReadyEvents.Type

const AppReadyMessage = UiSchema.TaggedEnum({
  TickedFrame: {},
  RemovedSplash: {}
})

const AppReadyPhase = Schema.Literals([
  "waiting",
  "signalled",
  "removed",
  "missing"
])

const AppReadyModel = Schema.Struct({
  phase: AppReadyPhase,
  frames: Schema.Number
})

/**
 * The readiness model of the initial splash screen, shared by the web
 * application and the Chrome extension. It renders nothing. While a splash
 * exists it waits for two animation frames and then reports `Ready` once; a
 * `splash-removed` document event reports `Removed` and cancels a pending
 * ready signal. Without a splash it reports `Missing` at mount and waits for
 * nothing. It uses no timer, no clock and no DOM access; the host dispatches
 * the events it reports and owns the splash element.
 */
export const AppReady = Html.component({
  name: "AppReady",
  props: AppReadyProps,
  model: AppReadyModel,
  message: AppReadyMessage,
  events: AppReadyEvents,
  restore: false
}).make({
  init: ($) =>
    $.props.hasSplash
      ? $.set({ phase: "waiting", frames: 0 })
      : $.set({ phase: "missing", frames: 0 }).emit(AppReadyEvents.Missing()),
  update: {
    TickedFrame: ($) => {
      if ($.model.phase !== "waiting") return $.model
      const frames = $.model.frames + 1
      if (frames < READY_FRAMES) return $.evolve({ frames })
      return $.evolve({ phase: "signalled", frames }).emit(
        AppReadyEvents.Ready()
      )
    },
    RemovedSplash: ($) => {
      if ($.model.phase === "missing" || $.model.phase === "removed") {
        return $.model
      }
      return $.evolve({ phase: "removed" }).emit(AppReadyEvents.Removed())
    }
  },
  subscriptions: ($) => [
    $.props.hasSplash && $.model.phase === "waiting"
      ? HtmlSubscription.onAnimationFrame(() => AppReadyMessage.TickedFrame())
      : undefined,
    $.props.hasSplash && $.model.phase !== "removed"
      ? HtmlSubscription.onCustomEvent(
          SPLASH_REMOVED_EVENT,
          () => AppReadyMessage.RemovedSplash()
        )
      : undefined
  ],
  view: (h) => h.text("")
})
