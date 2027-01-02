import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  EnableNotifications,
  EnableNotificationsEvents
} from "../src/enable-notifications.ts"

describe("EnableNotifications", () => {
  it.effect("renders the outline permission button with the caller's label", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EnableNotifications, {
        visible: true,
        label: "Értesítések engedélyezése"
      })
      const button = HtmlLocator.role("button", {
        name: "Értesítések engedélyezése"
      })

      scene
        .expect(button)
        .toHaveAccessibleName("Értesítések engedélyezése")
        .expect(button)
        .toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "outline",
          disabled: false,
          "data-disabled": false
        })
      scene.expect(Locator.className("review-desk-enable-notifications"))
        .toHaveText("Értesítések engedélyezése")
    }))

  it.effect("renders nothing interactive when permission cannot be asked", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EnableNotifications, {
        visible: false,
        label: "Enable notifications"
      })

      scene.expect(HtmlLocator.role("button")).toBeAbsent()
      scene
        .expect(Locator.attr("hidden", ""))
        .toHaveAttribute("aria-hidden", "true")
    }))

  it.effect("emits the permission request and follows label changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(EnableNotifications, {
        visible: true,
        label: "Értesítések engedélyezése"
      })
      const button = HtmlLocator.role("button", {
        name: "Értesítések engedélyezése"
      })

      yield* play.click(button)
      yield* play.expect(button).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([
        EnableNotificationsEvents.RequestedPermission()
      ])

      play.root.setProps({
        visible: true,
        label: "Enable notifications"
      })
      yield* play.expect(
        HtmlLocator.role("button", { name: "Enable notifications" })
      ).toHaveText("Enable notifications")

      play.root.setProps({ visible: false, label: "Enable notifications" })
      yield* play.expect(HtmlLocator.role("button")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
