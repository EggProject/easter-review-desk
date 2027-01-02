import { describe, expect, it } from "@effect/vitest"
import { Effect, Predicate, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  OkQuestion,
  OkQuestionEvents,
  OkQuestionLabels
} from "../src/ok-question.ts"

const labels: OkQuestionLabels = {
  clearComment: "Delete the comment on this image?",
  clearBoth: "Delete the comment and 2 marks on this image?",
  clearMarks: "Delete 2 marks on this image?",
  clearHint:
    "The image will be marked as “OK”. The agent’s marks will stay in place.",
  cancel: "Cancel",
  confirm: "Delete"
}

const hungarianLabels: OkQuestionLabels = {
  clearComment: "Törlöd a kép megjegyzését?",
  clearBoth: "Törlöd a kép megjegyzését és 2 jelölését?",
  clearMarks: "Törlöd a kép 2 jelölését?",
  clearHint:
    "A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.",
  cancel: "Mégse",
  confirm: "Törlöm"
}

const Harness = Html.component({
  name: "OkQuestionHarness",
  props: Schema.Struct({
    labels: OkQuestionLabels,
    marks: Schema.Number,
    comment: Schema.Boolean,
    pending: Schema.optional(Schema.Boolean),
    initialOpen: Schema.Boolean
  }),
  model: Schema.Struct({ open: Schema.Boolean, outcome: Schema.String }),
  message: OkQuestionEvents,
  events: OkQuestionEvents
}).make({
  init: ($) => ({ open: $.props.initialOpen, outcome: "pending" }),
  update: {
    Cancelled: ($) =>
      $.evolve({ open: false, outcome: "cancelled" }).emit(
        OkQuestionEvents.Cancelled()
      ),
    Confirmed: ($) =>
      $.evolve({ open: false, outcome: "confirmed" }).emit(
        OkQuestionEvents.Confirmed()
      ),
    Settled: ($, { open }) => $.emit(OkQuestionEvents.Settled({ open }))
  },
  view: (h, model) =>
    h.div(
      h.p.attr("role", "status").children(model.outcome),
      OkQuestion(h, {
        props: {
          open: model.open,
          marks: h.props.marks,
          comment: h.props.comment,
          labels: h.props.labels,
          ...(h.props.pending === undefined
            ? {}
            : { pending: h.props.pending })
        },
        onEmit: (event) => event
      })
    )
})

const finalFocusOf = (args: unknown): boolean | undefined => {
  if (!Predicate.hasProperty(args, "finalFocus")) return undefined
  return Predicate.isBoolean(args.finalFocus) ? args.finalFocus : undefined
}

describe("OkQuestion", () => {
  it.effect("composes the shared alert dialog with the clear-comment question and disabled final focus", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(OkQuestion, {
        open: true,
        marks: 0,
        comment: false,
        labels
      })
      const dialog = HtmlLocator.role("alertdialog", {
        name: labels.clearComment
      })
      const cancel = HtmlLocator.role("button", { name: labels.cancel })
      const confirm = HtmlLocator.role("button", { name: labels.confirm })

      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveText(
        [
          labels.clearComment,
          labels.clearHint,
          labels.cancel,
          labels.confirm
        ].join("")
      )
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: labels.clearComment,
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "alert-dialog-description"))
        .toHaveText(labels.clearHint)
      yield* play.expect(cancel).toHaveAttributes({
        class: "review-desk-button review-desk-alert-dialog-cancel",
        type: "button",
        "data-slot": "alert-dialog-cancel",
        "data-variant": "outline"
      })
      yield* play.expect(confirm).toHaveAttributes({
        class: "review-desk-button review-desk-alert-dialog-action",
        type: "button",
        "data-slot": "alert-dialog-action",
        "data-variant": "default"
      })
      yield* play.expect(cancel).toHaveAttribute("autofocus")
      yield* play.expect(confirm).toHaveAttribute("autofocus", false)
      yield* play.expect(Locator.attr("data-slot", "alert-dialog-overlay"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "alert-dialog-header"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "alert-dialog-footer"))
        .toExist()
      expect(play.root.emitted).toStrictEqual([])

      const testHost = yield* TestHost.TestHost
      const mount = testHost.host
        .mounts()
        .find((entry) => entry.mount.name === "TrackDialog")
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("OkQuestion: the alert dialog did not start its mount")
        )
      }
      expect(finalFocusOf(mount.mount.args)).toBe(false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("selects the question for the marks and comment state and follows label changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(OkQuestion, {
        open: true,
        marks: 0,
        comment: true,
        labels
      })

      yield* play
        .expect(
          HtmlLocator.role("alertdialog", { name: labels.clearComment })
        )
        .toExist()

      play.root.setProps({
        open: true,
        marks: 2,
        comment: false,
        labels
      })
      yield* play
        .expect(
          HtmlLocator.role("alertdialog", { name: labels.clearMarks })
        )
        .toExist()
      yield* play
        .expect(
          Locator.attr("data-slot", "alert-dialog-description")
        )
        .toHaveText(labels.clearHint)

      play.root.setProps({
        open: true,
        marks: 2,
        comment: true,
        labels
      })
      yield* play
        .expect(
          HtmlLocator.role("alertdialog", { name: labels.clearBoth })
        )
        .toExist()

      play.root.setProps({
        open: true,
        marks: 2,
        comment: true,
        labels: hungarianLabels
      })
      yield* play
        .expect(
          HtmlLocator.role("alertdialog", {
            name: hungarianLabels.clearBoth
          })
        )
        .toExist()
      yield* play
        .expect(
          Locator.attr("data-slot", "alert-dialog-description")
        )
        .toHaveText(hungarianLabels.clearHint)
      yield* play
        .expect(
          HtmlLocator.role("button", { name: hungarianLabels.cancel })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: hungarianLabels.confirm })
        )
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports only the cancelled outcome when the question is dismissed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        labels,
        marks: 2,
        comment: true,
        initialOpen: true
      })
      const dialog = HtmlLocator.role("alertdialog", {
        name: labels.clearBoth
      })

      yield* play.expect(dialog).toExist()
      yield* play.click(HtmlLocator.role("button", { name: labels.cancel }))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("cancelled")
      expect(play.root.emitted).toStrictEqual([OkQuestionEvents.Cancelled()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports only the confirmed outcome when the question is accepted", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        labels,
        marks: 2,
        comment: false,
        initialOpen: true
      })
      const dialog = HtmlLocator.role("alertdialog", {
        name: labels.clearMarks
      })

      yield* play.expect(dialog).toExist()
      yield* play.click(HtmlLocator.role("button", { name: labels.confirm }))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("confirmed")
      expect(play.root.emitted).toStrictEqual([OkQuestionEvents.Confirmed()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables both answers while the confirmation is pending", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(OkQuestion, {
        open: true,
        marks: 2,
        comment: true,
        pending: true,
        labels
      })
      const cancel = HtmlLocator.role("button", { name: labels.cancel })
      const confirm = HtmlLocator.role("button", { name: labels.confirm })

      yield* play.expect(cancel).toBeDisabled()
      yield* play.expect(confirm).toBeDisabled()
      yield* play.expect(cancel).toHaveAttribute("data-disabled")
      yield* play.expect(confirm).toHaveAttribute("data-disabled")
      expect(play.root.emitted).toStrictEqual([])

      play.root.setProps({
        open: true,
        marks: 2,
        comment: true,
        pending: false,
        labels
      })
      yield* play.expect(cancel).toBeEnabled()
      yield* play.expect(confirm).toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports every transition start and end with the settled outcome and close", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        labels,
        marks: 0,
        comment: false,
        initialOpen: true
      })
      const dialog = HtmlLocator.role("alertdialog", {
        name: labels.clearComment
      })
      const cancel = HtmlLocator.role("button", { name: labels.cancel })
      const testHost = yield* TestHost.TestHost
      const mount = testHost.host
        .mounts()
        .find((entry) => entry.mount.name === "TrackDialog")
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("OkQuestion: the alert dialog did not start its mount")
        )
      }

      yield* play.expect(dialog).toExist()
      mount.answer({ _tag: "ShowedPortal" })
      yield* TestHost.settle
      mount.answer({ _tag: "FinishedTransition", open: true })
      yield* TestHost.settle
      yield* play.click(cancel)
      yield* play.expect(Locator.attr("role", "status")).toHaveText("cancelled")
      mount.answer({ _tag: "FinishedTransition", open: false })
      yield* TestHost.settle

      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        OkQuestionEvents.Settled({ open: true }),
        OkQuestionEvents.Cancelled(),
        OkQuestionEvents.Settled({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
