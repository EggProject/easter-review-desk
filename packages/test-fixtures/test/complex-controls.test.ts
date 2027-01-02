import { PlaybackIntent } from "@easter-review-desk/ui-media-player/media-player"
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { ComplexControls } from "../src/browser/complex-controls.ts"
import { AttachVideo } from "../src/browser/complex-media.ts"
import { complexLabels } from "../src/browser/controls.ts"

for (const language of ["hu", "en"] as const) {
  it.effect("connects translated actions to their own controls in " + language, () =>
    Effect.gen(function* () {
      const props = yield* Effect.promise(() => complexLabels(language))
      const { labels, media } = props
      const play = yield* HtmlPlay.make(ComplexControls, props)
      const group = Locator.attr("data-example", "button-group")
      const decision = Locator.inside(group, Locator.tag("output"))
      const sidebar = Locator.attr("data-example", "sidebar")
      const inbox = Locator.inside(sidebar, HtmlLocator.role("button", { name: labels.inbox }))
      yield* play.click(Locator.inside(group, HtmlLocator.role("button", { name: labels.change })))
      yield* play.expect(decision).toHaveText(labels.change)
      yield* play.click(Locator.inside(sidebar, HtmlLocator.role("button", { name: labels.decisions })))
      yield* play.expect(inbox).toHaveAttribute("data-active", false)
      yield* play.expect(decision).toHaveText(labels.change)
      const clock = Locator.attr("data-slot", "media-player-current-time")
      const player = HtmlLocator.role("region", { name: media.recording })
      const state = { currentTime: 0, duration: 8, paused: true, playbackRate: 1, muted: true, volume: 1, fullscreen: false }
      yield* play.mounted(AttachVideo, { state, buffered: 8, seeking: false })
      yield* play.focus(player)
      yield* play.press("ArrowRight")
      const seek = AttachVideo({ intent: PlaybackIntent.SeekRequested({ time: 5 }), sequence: 1 })
      yield* play.expectMount(seek)
      yield* play.expect(clock).toHaveText("0:00")
      yield* play.mounted(seek, { state: { ...state, currentTime: 5 }, buffered: 8, seeking: false })
      yield* play.expect(clock).toHaveText("0:05")
      yield* play.expect(decision).toHaveText(labels.change)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
}
