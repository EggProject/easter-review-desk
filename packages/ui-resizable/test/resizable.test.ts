import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlMount } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene, TestHtmlHost } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Resizable } from "../src/resizable.ts"

const HarnessEvents = UiSchema.TaggedEnum({
  Resized: { sizes: Schema.Array(Schema.Number) }
})

const HarnessProps = Schema.Struct({
  orientation: Schema.optional(
    Schema.Literals(["horizontal", "vertical"])
  ),
  disabled: Schema.optional(Schema.Boolean),
  controlled: Schema.optional(Schema.Boolean),
  withHandle: Schema.optional(Schema.Boolean),
  handleLabel: Schema.optional(Schema.String),
  step: Schema.optional(Schema.Number),
  minSize: Schema.optional(Schema.Number),
  maxSize: Schema.optional(Schema.Number),
  firstMinSizePx: Schema.optional(Schema.Number),
  secondMinSizePx: Schema.optional(Schema.Number),
  firstDefaultSize: Schema.optional(Schema.Number),
  secondDefaultSize: Schema.optional(Schema.Number),
  initialSizes: Schema.optional(Schema.Array(Schema.Number))
})

const HarnessMessage = UiSchema.TaggedEnum({
  Resized: { sizes: Schema.Array(Schema.Number) }
})

const Harness = Html.component({
  name: "ResizableHarness",
  props: HarnessProps,
  model: Schema.Struct({
    sizes: Schema.Array(Schema.Number),
    changes: Schema.Number
  }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({
    sizes: [...($.props.initialSizes ?? [50, 50])],
    changes: 0
  }),
  update: {
    Resized: ($, { sizes }) =>
      $.evolve({
        sizes,
        changes: $.model.changes + 1
      }).emit(HarnessEvents.Resized({ sizes }))
  },
  view: (h, model) =>
    h.div(
      Resizable(h, {
        panels: [
          {
            content: "Inbox",
            defaultSize: h.props.firstDefaultSize ?? 50,
            minSize: h.props.minSize,
            minSizePx: h.props.firstMinSizePx,
            maxSize: h.props.maxSize
          },
          {
            content: "Decisions",
            defaultSize: h.props.secondDefaultSize ?? 50,
            minSize: h.props.minSize,
            minSizePx: h.props.secondMinSizePx,
            maxSize: h.props.maxSize
          }
        ],
        orientation: h.props.orientation,
        sizes: h.props.controlled === true
          ? model.sizes
          : undefined,
        step: h.props.step,
        disabled: h.props.disabled,
        withHandle: h.props.withHandle,
        handleLabel: h.props.handleLabel ?? "Resize panels",
        class: "caller-resizable",
        onEmit: {
          Resized: ({ sizes }) =>
            HarnessMessage.Resized({
              sizes: Array.from(sizes)
            })
        }
      }),
      h.span
        .attr("role", "status")
        .children(
          model.sizes.join(",") + ":" + String(model.changes)
        )
    )
})

const groupLocator = Locator.className(
  "review-desk-resizable-panel-group"
)
const separatorLocator = HtmlLocator.role("separator", {
  name: "Resize panels"
})
const firstPanelLocator = Locator.attr("data-index", "0")
const secondPanelLocator = Locator.attr("data-index", "1")
const barLocator = Locator.className(
  "review-desk-resizable-handle-bar"
)
const statusLocator = Locator.attr("role", "status")

const pointerAt = (
  x: number,
  y: number,
  pointerId = 1,
  button = 0,
  pointerType: "mouse" | "touch" | "pen" = "mouse"
): Html.PointerPayload => ({
  button,
  x,
  y,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId,
  pointerType
})

const measured = Layer.merge(
  TestHost.layer(),
  TestHtmlHost.layer({
    measure: () => ({
      x: 0,
      y: 0,
      width: 200,
      height: 100,
      top: 0,
      right: 200,
      bottom: 100,
      left: 0
    })
  })
)

describe("Resizable", () => {
  it.effect("renders complementary panels, a named separator and its handle bar", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        withHandle: true
      })

      scene
        .expect(groupLocator).toHaveAttributes({
          class:
            "caller-resizable review-desk-resizable-panel-group",
          role: "group",
          "data-slot": "resizable-panel-group",
          "aria-orientation": "horizontal",
          "data-orientation": "horizontal",
          "data-disabled": false
        })
        .expect(firstPanelLocator).toHaveAttributes({
          class: "review-desk-resizable-panel",
          "data-slot": "resizable-panel",
          "data-index": "0",
          "data-size": "50",
          style: "flex-grow:50;flex-basis:0%"
        })
        .expect(secondPanelLocator).toHaveAttributes({
          class: "review-desk-resizable-panel",
          "data-slot": "resizable-panel",
          "data-index": "1",
          "data-size": "50",
          style: "flex-grow:50;flex-basis:0%"
        })
        .expect(
          Locator.inside(groupLocator, Locator.text("Inbox"))
        ).toExist()
        .expect(
          Locator.inside(groupLocator, Locator.text("Decisions"))
        ).toExist()
        .expect(separatorLocator).toHaveAttributes({
          class: "review-desk-resizable-handle",
          role: "separator",
          "data-slot": "resizable-handle",
          "aria-label": "Resize panels",
          "aria-orientation": "vertical",
          "aria-valuenow": "50",
          "aria-valuemin": "0",
          "aria-valuemax": "100",
          tabindex: "0"
        })
        .expect(
          Locator.inside(separatorLocator, barLocator)
        ).toHaveAttributes({
          class: "review-desk-resizable-handle-bar",
          "aria-hidden": "true"
        })
    }))

  it.effect("moves the separator with arrow, Home and End keys and reports the sizes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { step: 5 })

      yield* play.focus(separatorLocator)
      yield* play.expect(separatorLocator).toBeFocused()
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "55",
        "aria-valuemin": "0",
        "aria-valuemax": "100"
      })
      yield* play.expect(firstPanelLocator).toHaveAttributes({
        "data-size": "55",
        style: "flex-grow:55;flex-basis:0%"
      })
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "45"
      )
      yield* play.expect(statusLocator).toHaveText("55,45:1")

      yield* play.keydown(separatorLocator, "ArrowLeft")
      yield* play.expect(statusLocator).toHaveText("50,50:2")
      yield* play.keydown(separatorLocator, "Home")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "0"
      )
      yield* play.expect(statusLocator).toHaveText("0,100:3")
      yield* play.keydown(separatorLocator, "End")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "100"
      )
      yield* play.expect(statusLocator).toHaveText("100,0:4")

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [55, 45] }),
        HarnessEvents.Resized({ sizes: [50, 50] }),
        HarnessEvents.Resized({ sizes: [0, 100] }),
        HarnessEvents.Resized({ sizes: [100, 0] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clamps the panels to their minimum and maximum sizes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        step: 30,
        minSize: 20,
        maxSize: 80
      })

      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "50",
        "aria-valuemin": "20",
        "aria-valuemax": "80"
      })
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "80"
      )
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.keydown(separatorLocator, "ArrowLeft")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "50"
      )
      yield* play.expect(statusLocator).toHaveText("50,50:2")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [80, 20] }),
        HarnessEvents.Resized({ sizes: [50, 50] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clamps an initial defaultSize above the maximum and shares the difference", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        firstDefaultSize: 90,
        secondDefaultSize: 10,
        maxSize: 80
      })

      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "80"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "20"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "80",
        "aria-valuemin": "20",
        "aria-valuemax": "80"
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clamps an initial defaultSize below the minimum and shares the difference", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        firstDefaultSize: 10,
        secondDefaultSize: 90,
        minSize: 20
      })

      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "20"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "80"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "20",
        "aria-valuemin": "20",
        "aria-valuemax": "80"
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("lets the parent own the sizes when they are passed in", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        controlled: true,
        initialSizes: [30, 70],
        step: 5
      })

      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "30"
      )
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "35"
      )
      yield* play.expect(statusLocator).toHaveText("35,65:1")
      yield* play.keydown(separatorLocator, "ArrowLeft")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "30"
      )
      yield* play.expect(statusLocator).toHaveText("30,70:2")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [35, 65] }),
        HarnessEvents.Resized({ sizes: [30, 70] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("drags the separator with the measured group width and ignores other pointers", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { step: 5 })

      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50)
      )
      yield* play.expect(groupLocator).toHaveAttribute(
        "data-dragging",
        ""
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(160, 50, 2)
      )
      yield* play.expectIgnored()
      yield* play.expect(statusLocator).toHaveText("50,50:0")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(160, 50)
      )
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "80"
      )
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(180, 50)
      )
      yield* play.expect(statusLocator).toHaveText("90,10:2")
      yield* play.fire(
        separatorLocator,
        "pointerup",
        pointerAt(180, 50)
      )
      yield* play.expect(groupLocator).toHaveAttribute(
        "data-dragging",
        false
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(190, 50)
      )
      yield* play.expectIgnored()
      yield* play.expect(statusLocator).toHaveText("90,10:2")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [80, 20] }),
        HarnessEvents.Resized({ sizes: [90, 10] })
      ])
    }).pipe(Effect.scoped, Effect.provide(measured))
  )

  it.effect("drags a vertical separator along the measured group height", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        orientation: "vertical"
      })

      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-orientation": "horizontal",
        "data-slot": "resizable-handle"
      })
      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(50, 40)
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(50, 70)
      )
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "80"
      )
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "80"
      )
    }).pipe(Effect.scoped, Effect.provide(measured))
  )

  it.effect("updates the sizes when a drag returns to the starting point and to the boundary", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        step: 5,
        minSize: 20,
        maxSize: 80
      })

      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50)
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(260, 50)
      )
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(180, 50)
      )
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(100, 50)
      )
      yield* play.expect(statusLocator).toHaveText("50,50:2")
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "50"
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(160, 50)
      )
      yield* play.expect(statusLocator).toHaveText("80,20:3")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(180, 50)
      )
      yield* play.expect(statusLocator).toHaveText("80,20:3")
      yield* play.fire(
        separatorLocator,
        "pointerup",
        pointerAt(180, 50)
      )
      yield* play.expect(groupLocator).toHaveAttribute(
        "data-dragging",
        false
      )
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [80, 20] }),
        HarnessEvents.Resized({ sizes: [50, 50] }),
        HarnessEvents.Resized({ sizes: [80, 20] })
      ])
    }).pipe(Effect.scoped, Effect.provide(measured)))

  it.effect("applies the last pointer movement when start, moves and stop arrive synchronously", () =>
    Effect.gen(function*() {
      const root = yield* TestHost.mount(Harness, { step: 5 })

      yield* TestHost.settle
      const separator = root.get(separatorLocator)
      Locator.fire(separator, "pointerdown", pointerAt(100, 50))
      Locator.fire(separator, "pointermove", pointerAt(160, 50))
      Locator.fire(separator, "pointermove", pointerAt(180, 50))
      Locator.fire(separator, "pointermove", pointerAt(170, 50))
      Locator.fire(separator, "pointerup", pointerAt(170, 50))
      yield* TestHost.settle

      const first = root.get(firstPanelLocator)
      if (first._tag !== "Element") {
        throw new Error("expected the first panel element")
      }
      expect(first.attrs["data-size"]).toBe("85")
      const second = root.get(secondPanelLocator)
      if (second._tag !== "Element") {
        throw new Error("expected the second panel element")
      }
      expect(second.attrs["data-size"]).toBe("15")
      expect(Locator.textOf(root.get(statusLocator))).toBe("85,15:1")
      const group = root.get(groupLocator)
      if (group._tag !== "Element") {
        throw new Error("expected the group element")
      }
      expect(group.attrs["data-dragging"]).toBeUndefined()
      expect(root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [85, 15] })
      ])
    }).pipe(Effect.scoped, Effect.provide(measured)))

  it.effect("ignores drags started with a non-primary mouse button", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { step: 5 })

      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50, 1, 2)
      )
      yield* play.expectIgnored()
      yield* play.expect(groupLocator).toHaveAttribute(
        "data-dragging",
        false
      )
      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50, 1, 1)
      )
      yield* play.expectIgnored()
      yield* play.expect(groupLocator).toHaveAttribute(
        "data-dragging",
        false
      )
      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50)
      )
      yield* play.expect(groupLocator).toHaveAttribute(
        "data-dragging",
        ""
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(160, 50)
      )
      yield* play.expect(statusLocator).toHaveText("80,20:1")
      yield* play.fire(
        separatorLocator,
        "pointerup",
        pointerAt(160, 50)
      )
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [80, 20] })
      ])
    }).pipe(Effect.scoped, Effect.provide(measured)))

  it.effect("keeps a disabled separator out of the tab order and ignores input", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { disabled: true })

      yield* play.expect(groupLocator).toHaveAttribute(
        "data-disabled",
        ""
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-disabled": "true",
        tabindex: false
      })
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expectIgnored()
      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50)
      )
      yield* play.expectIgnored()
      yield* play.expect(statusLocator).toHaveText("50,50:0")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(measured)))

  it.effect("converts a pixel minimum with the measured group length for layout, resizing and keyboard steps", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        firstDefaultSize: 68,
        secondDefaultSize: 32,
        secondMinSizePx: 210
      })

      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "68"
      )
      yield* play.mounted(HtmlMount.Size, { width: 600, height: 400 })
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "65"
      )
      yield* play.expect(secondPanelLocator).toHaveAttributes({
        "data-size": "35",
        style: "flex-grow:35;flex-basis:0%"
      })
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "65",
        "aria-valuemin": "0",
        "aria-valuemax": "65"
      })

      yield* play.mounted(HtmlMount.Size, { width: 800, height: 400 })
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "68"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "32"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "68",
        "aria-valuemin": "0",
        "aria-valuemax": "73.75"
      })

      yield* play.mounted(HtmlMount.Size, { width: 500, height: 400 })
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "58"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "58",
        "aria-valuemin": "0",
        "aria-valuemax": "58"
      })

      yield* play.focus(separatorLocator)
      yield* play.keydown(separatorLocator, "ArrowLeft")
      yield* play.expect(statusLocator).toHaveText("53,47:1")
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "53",
        "aria-valuemin": "0",
        "aria-valuemax": "58"
      })
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expect(statusLocator).toHaveText("58,42:2")
      yield* play.keydown(separatorLocator, "ArrowRight")
      yield* play.expect(statusLocator).toHaveText("58,42:2")
      yield* play.keydown(separatorLocator, "Home")
      yield* play.expect(statusLocator).toHaveText("0,100:3")
      yield* play.keydown(separatorLocator, "End")
      yield* play.expect(statusLocator).toHaveText("58,42:4")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [53, 47] }),
        HarnessEvents.Resized({ sizes: [58, 42] }),
        HarnessEvents.Resized({ sizes: [0, 100] }),
        HarnessEvents.Resized({ sizes: [58, 42] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("clamps a pointer drag at the pixel minimum of the measured group", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        firstMinSizePx: 40
      })

      yield* play.mounted(HtmlMount.Size, { width: 200, height: 100 })
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "50",
        "aria-valuemin": "20",
        "aria-valuemax": "100"
      })
      yield* play.fire(
        separatorLocator,
        "pointerdown",
        pointerAt(100, 50)
      )
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(20, 50)
      )
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "20"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "80"
      )
      yield* play.expect(statusLocator).toHaveText("20,80:1")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(100, 50)
      )
      yield* play.expect(statusLocator).toHaveText("50,50:2")
      yield* play.fire(
        separatorLocator,
        "pointermove",
        pointerAt(0, 50)
      )
      yield* play.expect(statusLocator).toHaveText("20,80:3")
      yield* play.fire(
        separatorLocator,
        "pointerup",
        pointerAt(0, 50)
      )
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Resized({ sizes: [20, 80] }),
        HarnessEvents.Resized({ sizes: [50, 50] }),
        HarnessEvents.Resized({ sizes: [20, 80] })
      ])
    }).pipe(Effect.scoped, Effect.provide(measured)))

  it.effect("keeps the percentage minimum when it exceeds the pixel minimum", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        firstDefaultSize: 70,
        secondDefaultSize: 30,
        minSize: 40,
        secondMinSizePx: 200
      })

      yield* play.mounted(HtmlMount.Size, { width: 1000, height: 500 })
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "60"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "40"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "60",
        "aria-valuemin": "40",
        "aria-valuemax": "60"
      })
      yield* play.mounted(HtmlMount.Size, { width: 400, height: 500 })
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "50"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "50"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-valuenow": "50",
        "aria-valuemin": "40",
        "aria-valuemax": "50"
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("uses the measured height for a vertical pixel minimum", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        orientation: "vertical",
        firstDefaultSize: 70,
        secondDefaultSize: 30,
        secondMinSizePx: 150
      })

      yield* play.mounted(HtmlMount.Size, { width: 400, height: 300 })
      yield* play.expect(firstPanelLocator).toHaveAttribute(
        "data-size",
        "50"
      )
      yield* play.expect(secondPanelLocator).toHaveAttribute(
        "data-size",
        "50"
      )
      yield* play.expect(separatorLocator).toHaveAttributes({
        "aria-orientation": "horizontal",
        "aria-valuenow": "50",
        "aria-valuemin": "0",
        "aria-valuemax": "50"
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("observes the group size only when a panel has a pixel minimum", () =>
    Effect.gen(function*() {
      const host = yield* TestHost.TestHost
      yield* HtmlPlay.make(Harness, { minSize: 20, maxSize: 80 })
      expect(host.host.mounts().map((entry) => entry.mount.name))
        .toStrictEqual([])
      yield* HtmlPlay.make(Harness, { secondMinSizePx: 0 })
      expect(host.host.mounts().map((entry) => entry.mount.name))
        .toStrictEqual([])
      yield* HtmlPlay.make(Harness, { secondMinSizePx: 120 })
      expect(host.host.mounts().map((entry) => entry.mount.name))
        .toStrictEqual(["Size"])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
