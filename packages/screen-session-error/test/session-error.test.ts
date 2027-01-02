import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SessionError, SessionErrorEvents } from "../src/session-error.ts"
import type { SessionErrorLabels } from "../src/session-error.ts"

const hungarian: SessionErrorLabels = {
  title: "A munkamenet nem indítható el.",
  description:
    "Ellenőrizd a kapcsolatot, majd próbáld újra. Ha a hiba továbbra is fennáll, jelezd a Desk üzemeltetőjének.",
  retry: "Újrapróbálás"
}

const english: SessionErrorLabels = {
  title: "Couldn’t start a session.",
  description:
    "Check your connection and try again. If the problem persists, contact your Desk administrator.",
  retry: "Try again"
}

const refreshPaths = {
  head: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
  top: "M21 3v5h-5",
  tail: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
  bottom: "M8 16H3v5"
} as const

describe("SessionError", () => {
  it.effect("shows the localized failure with the shared error state and retry button", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SessionError, { labels: hungarian })
      const retry = HtmlLocator.role("button", { name: hungarian.retry })
      const icon = Locator.inside(retry, Locator.tag("svg"))

      scene
        .expect(Locator.tag("main")).toHaveAttribute(
          "class",
          "review-desk-session-error"
        )
        .expect(Locator.className("review-desk-error-state")).toExist()
        .expect(Locator.attr("data-slot", "card")).toHaveAttributes({
          class: "review-desk-card review-desk-error-card",
          "data-size": "default"
        })
        .expect(Locator.attr("data-slot", "card-header")).toHaveAttribute(
          "class",
          "review-desk-card-header review-desk-error-header"
        )
        .expect(HtmlLocator.role("alert")).toHaveAttributes({
          role: "alert",
          class: "review-desk-card-title",
          "data-slot": "card-title"
        })
        .expect(HtmlLocator.role("alert")).toHaveText(hungarian.title)
        .expect(Locator.attr("data-slot", "card-description")).toHaveText(
          hungarian.description
        )
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "card-content"),
            Locator.tag("button")
          )
        ).toExist()
        .expect(retry).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button"
        })
        .expect(retry).toHaveAccessibleName(hungarian.retry)
        .expect(retry).toBeEnabled()
        .expect(icon).toHaveAttributes({
          xmlns: "http://www.w3.org/2000/svg",
          width: "24",
          height: "24",
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
          "data-icon": "inline-start",
          class: "lucide lucide-refresh-cw review-desk-session-error-icon"
        })
        .expect(Locator.inside(retry, Locator.tag("path"))).toHaveCount(4)
        .expect(
          Locator.inside(retry, Locator.attr("d", refreshPaths.head))
        ).toExist()
        .expect(
          Locator.inside(retry, Locator.attr("d", refreshPaths.top))
        ).toExist()
        .expect(
          Locator.inside(retry, Locator.attr("d", refreshPaths.tail))
        ).toExist()
        .expect(
          Locator.inside(retry, Locator.attr("d", refreshPaths.bottom))
        ).toExist()
    }))

  it.effect("reports every retry press to its parent", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SessionError, { labels: hungarian })
      const retry = HtmlLocator.role("button", { name: hungarian.retry })

      yield* play.click(retry)
      yield* play.click(retry)

      expect(play.root.emitted).toStrictEqual([
        SessionErrorEvents.RequestedRetry(),
        SessionErrorEvents.RequestedRetry()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates the title, description and retry text from new props", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SessionError, { labels: hungarian })

      play.root.setProps({ labels: english })

      yield* play.expect(HtmlLocator.role("alert")).toHaveText(english.title)
      yield* play.expect(Locator.text(hungarian.title)).toBeAbsent()
      yield* play.expect(Locator.attr("data-slot", "card-description"))
        .toHaveText(english.description)
      const retry = HtmlLocator.role("button", { name: english.retry })
      yield* play.expect(retry).toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: hungarian.retry }))
        .toBeAbsent()
      yield* play.expect(Locator.inside(retry, Locator.tag("svg"))).toExist()
      yield* play.expect(Locator.inside(retry, Locator.tag("path")))
        .toHaveCount(4)

      yield* play.click(retry)
      expect(play.root.emitted).toStrictEqual([
        SessionErrorEvents.RequestedRetry()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the typed retry event", () =>
    Effect.sync(() => {
      const event = SessionErrorEvents.RequestedRetry()
      expect(event._tag).toBe("RequestedRetry")
      expect(event).toStrictEqual(SessionErrorEvents.RequestedRetry())
    }))
})
