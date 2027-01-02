import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  FrameComment,
  FrameCommentEvents,
  FrameCommentLabels
} from "../src/frame-comment.ts"

const labels: FrameCommentLabels = {
  title: "Comment on the whole image",
  hint: "This comment applies to the whole image. Saving it marks the image as “Change needed”.",
  save: "Save comment",
  cancel: "Cancel"
}

const hungarianLabels: FrameCommentLabels = {
  title: "Megjegyzés az egész képhez",
  hint: "Nem egy kerethez tartozik. Mentéskor a kép „Változtatás kell” jelzést kap.",
  save: "Megjegyzés mentése",
  cancel: "Mégse"
}

const HarnessProps = Schema.Struct({
  saved: Schema.String,
  waiting: Schema.Boolean,
  disabled: Schema.optional(Schema.Boolean),
  labels: FrameCommentLabels,
  cancelKey: Schema.String,
  initialText: Schema.optional(Schema.String)
})

interface HarnessInput {
  readonly saved: string
  readonly waiting: boolean
  readonly labels: FrameCommentLabels
  readonly cancelKey: string
  readonly disabled?: boolean
  readonly initialText?: string
}

const harnessProps = (input: HarnessInput) => ({
  saved: input.saved,
  waiting: input.waiting,
  labels: input.labels,
  cancelKey: input.cancelKey,
  ...(input.disabled === undefined ? {} : { disabled: input.disabled }),
  ...(input.initialText === undefined
    ? {}
    : { initialText: input.initialText })
})

const HarnessMessage = UiSchema.TaggedEnum({
  ResetText: {},
  ChangedText: { text: Schema.String },
  RequestedSave: {},
  RequestedCancel: {}
})

const Harness = Html.component({
  name: "FrameCommentHarness",
  props: HarnessProps,
  model: Schema.Struct({ text: Schema.String }),
  message: HarnessMessage,
  events: FrameCommentEvents
}).make({
  init: ($) => ({ text: $.props.initialText ?? $.props.saved }),
  onPropsChange: (props, previous) =>
    props.saved === previous.saved
      ? undefined
      : HarnessMessage.ResetText(),
  update: {
    ResetText: ($) => $.evolve({ text: $.props.saved }),
    ChangedText: ($, { text }) =>
      $.evolve({
        text: text.trim() === $.props.saved ? $.props.saved : text
      }).emit(FrameCommentEvents.ChangedText({ text })),
    RequestedSave: ($) => $.emit(FrameCommentEvents.RequestedSave()),
    RequestedCancel: ($) => $.emit(FrameCommentEvents.RequestedCancel())
  },
  view: (h, model) =>
    FrameComment(h, {
      props: {
        saved: h.props.saved,
        text: model.text,
        waiting: h.props.waiting,
        labels: h.props.labels,
        cancelKey: h.props.cancelKey,
        ...(h.props.disabled === undefined
          ? {}
          : { disabled: h.props.disabled })
      },
      onEmit: {
        ChangedText: ({ text }) => HarnessMessage.ChangedText({ text }),
        RequestedSave: () => HarnessMessage.RequestedSave(),
        RequestedCancel: () => HarnessMessage.RequestedCancel()
      }
    })
})

const textboxName = labels.title
const textbox = HtmlLocator.role("textbox", { name: textboxName })
const saveButton = HtmlLocator.role("button", { name: labels.save })
const cancelButton = HtmlLocator.role("button", { name: labels.cancel })

describe("FrameComment", () => {
  it.effect("shows the saved comment as a labelled section when the review is not waiting", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "Please check the header.",
          waiting: false,
          labels,
          cancelKey: "Escape"
        })
      )
      const section = Locator.className("review-desk-frame-comment-saved")
      const heading = HtmlLocator.role("heading", {
        name: labels.title,
        level: 2
      })
      const comment = Locator.className("review-desk-frame-comment-text")

      yield* play.expect(Locator.className("review-desk-frame-comment"))
        .toExist()
      yield* play.expect(section).toExist()
      yield* play.expect(heading).toHaveText(labels.title)
      yield* play.expect(comment).toHaveText("Please check the header.")
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("textbox")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button")).toBeAbsent()

      const sectionAttrs = play.root.get(section).attrs
      const headingAttrs = play.root.get(heading).attrs
      expect(sectionAttrs?.["aria-labelledby"]).toBeDefined()
      expect(sectionAttrs?.["aria-labelledby"]).toBe(headingAttrs?.id)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
  it.effect("renders nothing visible when not waiting and no comment is saved", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "",
          waiting: false,
          labels,
          cancelKey: "Escape"
        })
      )

      yield* play.expect(Locator.className("review-desk-frame-comment"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "field-label"))
        .toBeAbsent()
      yield* play.expect(Locator.className("review-desk-frame-comment-saved"))
        .toBeAbsent()
      yield* play.expect(HtmlLocator.role("heading")).toBeAbsent()
      yield* play.expect(Locator.tag("form")).toBeAbsent()
      yield* play.expect(Locator.attr("data-slot", "field-description"))
        .toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("builds the waiting comment form with its shared field, hint and button wiring", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "",
          waiting: true,
          labels,
          cancelKey: "Escape"
        })
      )
      const label = Locator.attr("data-slot", "field-label")
      const description = Locator.attr("data-slot", "field-description")

      yield* play.expect(Locator.tag("form")).toHaveAttributes({
        class: "review-desk-frame-comment-form"
      })
      yield* play.expect(Locator.attr("data-slot", "field-group"))
        .toHaveAttributes({
          class: "review-desk-field-group",
          "data-slot": "field-group"
        })
      yield* play.expect(Locator.attr("data-slot", "field")).toHaveAttributes({
        class: "review-desk-field",
        role: "group",
        "data-slot": "field",
        "data-orientation": "vertical"
      })
      yield* play.expect(Locator.attr("data-slot", "field")).toHaveAttribute(
        "data-disabled",
        false
      )
      yield* play.expect(label).toHaveAttributes({
        class: "review-desk-label review-desk-field-label",
        "data-slot": "field-label"
      })
      yield* play.expect(label).toHaveText(labels.title)
      yield* play.expect(textbox).toHaveValue("")
      yield* play
        .expect(Locator.attr("data-slot", "textarea"))
        .toHaveAttributes({
          class: "review-desk-textarea",
          "data-slot": "textarea"
        })
      yield* play.expect(description).toHaveText(labels.hint)
      yield* play.expect(saveButton).toHaveAttributes({
        class: "review-desk-button",
        type: "submit",
        "data-variant": "outline"
      })
      yield* play.expect(saveButton).toBeDisabled()
      yield* play.expect(cancelButton).toBeAbsent()

      const fieldId = play.root.get(textbox).attrs?.id
      const labelAttrs = play.root.get(label).attrs
      const descriptionAttrs = play.root.get(description).attrs
      const textAttrs = play.root.get(textbox).attrs
      expect(labelAttrs?.for).toBeDefined()
      expect(labelAttrs?.for).toBe(fieldId)
      expect(textAttrs?.["aria-describedby"]).toBe(descriptionAttrs?.id)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("emits typing, save and cancel events with the configured button states", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "",
          waiting: true,
          labels,
          cancelKey: "Escape"
        })
      )

      yield* play.type(textbox, "Check the header")
      yield* play.expect(textbox).toHaveValue("Check the header")
      yield* play.expect(saveButton).toBeEnabled()
      yield* play.expect(cancelButton).toHaveAttributes({
        class: "review-desk-button review-desk-frame-comment-cancel",
        type: "button",
        "data-variant": "ghost"
      })
      yield* play.expect(cancelButton).toBeEnabled()

      yield* play.click(saveButton)
      yield* play.expect(textbox).toHaveValue("Check the header")
      yield* play.submit(textbox)
      yield* play.click(cancelButton)

      expect(play.root.emitted).toStrictEqual([
        FrameCommentEvents.ChangedText({ text: "Check the header" }),
        FrameCommentEvents.RequestedSave(),
        FrameCommentEvents.RequestedSave(),
        FrameCommentEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps a dismissed whitespace-only edit visible while the saved text is unchanged", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "Hello",
          waiting: true,
          labels,
          cancelKey: "Escape"
        })
      )

      yield* play.type(textbox, "Hello   ")
      yield* play.expect(textbox).toHaveValue("Hello   ")
      yield* play.expect(saveButton).toBeDisabled()
      yield* play.expect(cancelButton).toBeAbsent()
      yield* play.submit(textbox)
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([
        FrameCommentEvents.ChangedText({ text: "Hello   " })
      ])

      yield* play.type(textbox, "Hello   world")
      yield* play.expect(textbox).toHaveValue("Hello   world")
      yield* play.expect(saveButton).toBeEnabled()
      yield* play.expect(cancelButton).toBeEnabled()

      yield* play.type(textbox, "Hello ")
      yield* play.expect(textbox).toHaveValue("Hello ")
      yield* play.expect(saveButton).toBeDisabled()
      yield* play.expect(cancelButton).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps a whitespace-only new comment visible but unsavable", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "",
          waiting: true,
          labels,
          cancelKey: "Escape"
        })
      )

      yield* play.type(textbox, "   ")
      yield* play.expect(textbox).toHaveValue("   ")
      yield* play.expect(saveButton).toBeDisabled()
      yield* play.expect(cancelButton).toBeAbsent()
      yield* play.submit(textbox)
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([
        FrameCommentEvents.ChangedText({ text: "   " })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("locks the field and Save while keeping Cancel visible and disabled, and follows label changes", () =>
    Effect.gen(function*() {
      const initial = harnessProps({
        saved: "Hello",
        waiting: true,
        disabled: true,
        labels,
        cancelKey: "Escape",
        initialText: "Hello world"
      })
      const play = yield* HtmlPlay.make(Harness, initial)

      yield* play.expect(Locator.attr("data-slot", "field")).toHaveAttribute(
        "data-disabled",
        "true"
      )
      yield* play.expect(textbox).toBeDisabled()
      yield* play.expect(textbox).toHaveValue("Hello world")
      yield* play.expect(saveButton).toBeDisabled()
      yield* play.expect(cancelButton).toBeDisabled()
      yield* play.expect(cancelButton).toHaveAttributes({
        class: "review-desk-button review-desk-frame-comment-cancel",
        "data-variant": "ghost"
      })
      yield* play.submit(textbox)
      yield* play.expectIgnored()

      play.root.setProps({
        ...initial,
        labels: hungarianLabels
      })
      yield* play
        .expect(
          HtmlLocator.role("textbox", { name: hungarianLabels.title })
        )
        .toHaveValue("Hello world")
      yield* play
        .expect(Locator.attr("data-slot", "field-description"))
        .toHaveText(hungarianLabels.hint)
      yield* play
        .expect(
          HtmlLocator.role("button", { name: hungarianLabels.save })
        )
        .toBeDisabled()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: hungarianLabels.cancel })
        )
        .toBeDisabled()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("cancels a dirty comment with the configured cancel key outside composition", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "Hello",
          waiting: true,
          labels,
          cancelKey: "Escape",
          initialText: "Hello world"
        })
      )

      yield* play.keydown(textbox, "Escape", { composing: true })
      yield* play.expectIgnored()
      yield* play.keydown(textbox, "Enter")
      yield* play.expectIgnored()
      yield* play.keydown(textbox, "Escape")

      expect(play.root.emitted).toStrictEqual([
        FrameCommentEvents.RequestedCancel()
      ])

      const clean = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "Hello",
          waiting: true,
          labels,
          cancelKey: "Escape"
        })
      )
      yield* clean.keydown(textbox, "Escape")
      yield* clean.expectIgnored()
      expect(clean.root.emitted).toStrictEqual([])

      const configured = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          saved: "Hello",
          waiting: true,
          labels,
          cancelKey: "F2",
          initialText: "Hello world"
        })
      )
      yield* configured.keydown(textbox, "Escape")
      yield* configured.expectIgnored()
      yield* configured.keydown(textbox, "F2")
      expect(configured.root.emitted).toStrictEqual([
        FrameCommentEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("clears a stale whitespace edit when the saved comment changes", () =>
    Effect.gen(function*() {
      const initial = harnessProps({
        saved: "Hello",
        waiting: true,
        labels,
        cancelKey: "Escape"
      })
      const play = yield* HtmlPlay.make(Harness, initial)

      yield* play.type(textbox, "Hello   ")
      yield* play.expect(textbox).toHaveValue("Hello   ")
      yield* play.expect(saveButton).toBeDisabled()

      play.root.setProps({
        ...initial,
        saved: "Updated"
      })
      yield* play.expect(textbox).toHaveValue("Updated")
      yield* play.expect(saveButton).toBeDisabled()
      yield* play.expect(cancelButton).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
