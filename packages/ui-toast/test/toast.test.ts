import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestGlobalEvents
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Toast, ToastEvents, Toaster } from "../src/toast.ts"
import type { ToastProps } from "../src/toast.ts"

const Gallery = Html.component({
  name: "ToastGallery",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Toaster(h, {
      props: { label: "Értesítések", notificationsKeyCode: "F6" },
      children: [
        Toast(h, {
          key: "error",
          props: {
            type: "error",
            typeLabel: "Hiba",
            title: "Nem sikerült menteni",
            description: "Próbáld újra később.",
            closeLabel: "Értesítés bezárása"
          },
          onEmit: {
            Dismissed: () => undefined,
            ActionPressed: () => undefined
          }
        }),
        Toast(h, {
          key: "success",
          props: {
            type: "success",
            typeLabel: "Siker",
            title: "Döntés rögzítve",
            closeLabel: "Értesítés bezárása"
          },
          onEmit: {
            Dismissed: () => undefined,
            ActionPressed: () => undefined
          }
        }),
        Toast(h, {
          key: "warning",
          props: {
            type: "warning",
            typeLabel: "Figyelmeztetés",
            title: "A kapcsolat megszakadt",
            closeLabel: "Értesítés bezárása"
          },
          onEmit: {
            Dismissed: () => undefined,
            ActionPressed: () => undefined
          }
        }),
        Toast(h, {
          key: "info",
          props: {
            typeLabel: "Értesítés",
            title: "Új tétel érkezett",
            actionLabel: "Megnyitás",
            closeLabel: "Értesítés bezárása"
          },
          onEmit: {
            Dismissed: () => undefined,
            ActionPressed: () => undefined
          }
        })
      ]
    })
})

const ToastHarnessMessage = UiSchema.TaggedEnum({
  RequestedShow: {},
  DismissedToast: {},
  ActionPressedToast: {},
  PressedOutsideKey: {}
})

const ToastHarness = Html.component({
  name: "ToastHarness",
  props: Schema.Struct({
    action: Schema.Boolean,
    notificationsKeyCode: Schema.optional(Schema.NonEmptyString)
  }),
  model: Schema.Struct({
    visible: Schema.Boolean,
    actions: Schema.Number
  }),
  message: ToastHarnessMessage,
  events: ToastEvents
}).make({
  init: () => ({ visible: false, actions: 0 }),
  update: {
    RequestedShow: ($) => $.evolve({ visible: true }),
    DismissedToast: ($) =>
      $.evolve({ visible: false }).emit(ToastEvents.Dismissed()),
    ActionPressedToast: ($) =>
      $.evolve({ actions: (actions) => actions + 1 }).emit(
        ToastEvents.ActionPressed()
      ),
    PressedOutsideKey: ($) => $.model
  },
  view: (h, model) => {
    const withoutAction: ToastProps = {
      type: "success",
      typeLabel: "Siker",
      title: "Döntés rögzítve",
      closeLabel: "Értesítés bezárása"
    }
    const withAction: ToastProps = {
      type: "info",
      typeLabel: "Értesítés",
      title: "Új tétel érkezett",
      actionLabel: "Megnyitás",
      closeLabel: "Értesítés bezárása"
    }
    const notificationsKeyCode = h.props.notificationsKeyCode
    return h.div(
      h.button
        .attr("type", "button")
        .on("click", ToastHarnessMessage.RequestedShow())
        .children("Értesítés megjelenítése"),
      h.button
        .attr("type", "button")
        .on("keydown", ToastHarnessMessage.PressedOutsideKey())
        .children("Külső gomb"),
      Toaster(h, {
        onDismiss: ToastHarnessMessage.DismissedToast(),
        props: {
          label: "Értesítések",
          ...(notificationsKeyCode === undefined
            ? {}
            : { notificationsKeyCode })
        },
        children: [
          model.visible
            ? Toast(h, {
              props: h.props.action ? withAction : withoutAction,
              onEmit: {
                Dismissed: () => ToastHarnessMessage.DismissedToast(),
                ActionPressed: () => ToastHarnessMessage.ActionPressedToast()
              }
            })
            : undefined
        ]
      }),
      h.p
        .attr("role", "status")
        .children(
          `${model.visible ? "shown" : "hidden"},${String(model.actions)}`
        )
    )
  }
})

describe("Toast", () => {
  it.effect("shows the four notification types with their announced labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Gallery, {})
      const region = Locator.attr("data-slot", "toaster")

      yield* play.expect(region).toHaveAttributes({
        role: "region",
        "aria-label": "Értesítések",
        "aria-live": "polite",
        "aria-relevant": "additions text",
        "aria-atomic": "false"
      })
      yield* play.expect(Locator.attr("data-slot", "toast")).toHaveCount(4)
      yield* play
        .expect(HtmlLocator.role("group", { name: "Hiba" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: "Siker" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: "Figyelmeztetés" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: "Értesítés" }))
        .toExist()
      yield* play.expect(Locator.attr("data-type", "error")).toExist()
      yield* play.expect(Locator.attr("data-type", "success")).toExist()
      yield* play.expect(Locator.attr("data-type", "warning")).toExist()
      yield* play.expect(Locator.attr("data-type", "info")).toExist()
      yield* play.expect(Locator.attr("data-slot", "toast-icon")).toHaveCount(4)
      yield* play
        .expect(Locator.attr("data-slot", "toast-title"))
        .toHaveCount(4)
      yield* play
        .expect(Locator.attr("data-slot", "toast-description"))
        .toHaveCount(1)
      yield* play.expect(Locator.attr("data-slot", "toast-action")).toHaveCount(1)
      yield* play
        .expect(HtmlLocator.role("button", { name: "Megnyitás" }))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "toast-close"))
        .toHaveCount(4)
      yield* play.expect(Locator.text("Döntés rögzítve")).toExist()
      yield* play.expect(Locator.text("Próbáld újra később.")).toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows a notification and removes it when it is closed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ToastHarness, { action: false })
      const toast = Locator.attr("data-slot", "toast")
      const show = HtmlLocator.role("button", {
        name: "Értesítés megjelenítése"
      })
      const close = HtmlLocator.role("button", { name: "Értesítés bezárása" })

      yield* play.expect(toast).toBeAbsent()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("hidden,0")

      yield* play.click(show)

      yield* play.expect(toast).toExist()
      yield* play
        .expect(HtmlLocator.role("group", { name: "Siker" }))
        .toHaveText("Döntés rögzítve")
      yield* play.expect(toast).toHaveAttribute("data-type", "success")
      yield* play.expect(close).toExist()
      yield* play.expect(close).toHaveAttribute("data-slot", "toast-close")
      yield* play.expect(Locator.attr("role", "status")).toHaveText("shown,0")
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(close)

      yield* play.expect(toast).toBeAbsent()
      yield* play.expect(close).toBeAbsent()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("hidden,0")
      expect(play.root.emitted).toStrictEqual([ToastEvents.Dismissed()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("dismisses the focused notification on Escape, not during text entry or outside it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ToastHarness, { action: false })
      const toast = Locator.attr("data-slot", "toast")
      const status = Locator.attr("role", "status")
      const show = HtmlLocator.role("button", {
        name: "Értesítés megjelenítése"
      })
      const outside = HtmlLocator.role("button", { name: "Külső gomb" })
      const close = HtmlLocator.role("button", { name: "Értesítés bezárása" })

      yield* play.click(show)
      yield* play.expect(toast).toExist()

      yield* play.focus(outside)
      yield* play.expect(outside).toBeFocused()
      yield* play.keydown(outside, "Escape")
      yield* play.expect(toast).toExist()
      yield* play.expect(status).toHaveText("shown,0")
      expect(play.root.emitted).toStrictEqual([])

      yield* play.focus(close)
      yield* play.expect(close).toBeFocused()
      yield* play.keydown(close, "Enter")
      yield* play.expectIgnored()
      yield* play.expect(toast).toExist()
      yield* play.keydown(close, "Escape", { editable: true })
      yield* play.expectIgnored()
      yield* play.expect(toast).toExist()
      yield* play.keydown(close, "Escape", { composing: true })
      yield* play.expectIgnored()
      yield* play.expect(toast).toExist()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.keydown(close, "Escape")
      yield* play.expect(toast).toBeAbsent()
      yield* play.expect(close).toBeAbsent()
      yield* play.expect(status).toHaveText("hidden,0")
      expect(play.root.emitted).toStrictEqual([ToastEvents.Dismissed()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports its action without closing the notification", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ToastHarness, { action: true })
      const toast = Locator.attr("data-slot", "toast")
      const action = HtmlLocator.role("button", { name: "Megnyitás" })

      yield* play.click(
        HtmlLocator.role("button", { name: "Értesítés megjelenítése" })
      )
      yield* play.expect(toast).toExist()
      yield* play.expect(action).toExist()
      yield* play.expect(action).toHaveAttribute("data-slot", "toast-action")

      yield* play.click(action)

      yield* play.expect(toast).toExist()
      yield* play.expect(Locator.text("Új tétel érkezett")).toExist()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("shown,1")
      expect(play.root.emitted).toStrictEqual([ToastEvents.ActionPressed()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("focuses the notification list on its configured key only while notifications are visible", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ToastHarness, {
        action: false,
        notificationsKeyCode: "F6"
      })
      const toaster = Locator.attr("data-slot", "toaster")
      const toast = Locator.attr("data-slot", "toast")
      const show = HtmlLocator.role("button", {
        name: "Értesítés megjelenítése"
      })
      const outside = HtmlLocator.role("button", { name: "Külső gomb" })
      const close = HtmlLocator.role("button", { name: "Értesítés bezárása" })

      yield* play.expect(toaster).toHaveAttribute("tabindex", "-1")
      yield* play.focus(outside)
      yield* play.expect(outside).toBeFocused()

      expect(
        yield* TestGlobalEvents.fire("document", "keydown", {
          key: "F6",
          code: "F6"
        })
      ).toBe(false)
      yield* TestHost.settle
      yield* play.expect(outside).toBeFocused()

      yield* play.click(show)
      yield* play.expect(toast).toExist()
      yield* play.focus(outside)
      yield* play.expect(outside).toBeFocused()

      expect(
        yield* TestGlobalEvents.fire("document", "keydown", {
          key: "F8",
          code: "F8"
        })
      ).toBe(false)
      yield* TestHost.settle
      yield* play.expect(outside).toBeFocused()

      expect(
        yield* TestGlobalEvents.fire("document", "keydown", {
          key: "F6",
          code: "F6"
        })
      ).toBe(true)
      yield* TestHost.settle
      yield* play.expect(toaster).toBeFocused()
      yield* play.keydown(toaster, "Escape")
      yield* play.expect(toast).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([ToastEvents.Dismissed()])
      yield* play.click(show)
      yield* play.expect(toast).toExist()

      yield* play.focus(close)
      yield* play.click(close)
      yield* play.expect(toast).toBeAbsent()
      yield* play.focus(outside)
      yield* play.expect(outside).toBeFocused()

      expect(
        yield* TestGlobalEvents.fire("document", "keydown", {
          key: "F6",
          code: "F6"
        })
      ).toBe(false)
      yield* TestHost.settle
      yield* play.expect(outside).toBeFocused()
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestGlobalEvents.layer))
    )
  )

  it.effect("leaves keyboard shortcuts to its caller when no key code is configured", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ToastHarness, { action: false })
      const toast = Locator.attr("data-slot", "toast")
      const show = HtmlLocator.role("button", {
        name: "Értesítés megjelenítése"
      })
      const outside = HtmlLocator.role("button", { name: "Külső gomb" })

      yield* play.click(show)
      yield* play.expect(toast).toExist()
      yield* play.focus(outside)
      yield* play.expect(outside).toBeFocused()

      expect(
        yield* TestGlobalEvents.fire("document", "keydown", {
          key: "F6",
          code: "F6"
        })
      ).toBe(false)
      yield* TestHost.settle
      yield* play.expect(outside).toBeFocused()
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestGlobalEvents.layer))
    )
  )
})
