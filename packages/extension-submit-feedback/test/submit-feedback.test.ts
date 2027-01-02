import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  SubmitFeedback,
  SubmitFeedbackChoiceError,
  SubmitFeedbackEvents,
  SubmitFeedbackProps,
  SubmitFeedbackStatus
} from "../src/submit-feedback.ts"
import type {
  SubmitFeedbackDraft,
  SubmitFeedbackLabels
} from "../src/submit-feedback.ts"

const labelsHu: SubmitFeedbackLabels = {
  send: "Beküldés",
  sending: "Beküldés…",
  pending: "A beküldés folyamatban van.",
  capturing: "A jelölés képe készül…",
  addMark: "A beküldéshez adj hozzá legalább egy jelölést.",
  addServer: "A beküldéshez add meg a Desk szerver címét.",
  sent: "Beküldve",
  open: "Megnyitás a Deskben",
  settings: "Beállítások megnyitása",
  settingsFailed: "Nem sikerült megnyitni a beállításokat.",
  loading: "Betöltés"
}

const labelsEn: SubmitFeedbackLabels = {
  send: "Submit",
  sending: "Submitting…",
  pending: "Submission in progress.",
  capturing: "Capturing the mark…",
  addMark: "Add at least one mark to submit.",
  addServer: "Enter the Desk server address to submit.",
  sent: "Submitted",
  open: "Open in Desk",
  settings: "Open settings",
  settingsFailed: "Could not open settings.",
  loading: "Loading"
}

const submissionsUrl = "https://desk.example.com/submissions/1"
const choicesMessageHu = "A Desk szerver nem érhető el."
const choicesMessageEn = "The Desk server is unavailable."
const submitMessageHu = "A beküldés nem mentődött (HTTP 500)."

const sendPath =
  "M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z"
const sendShaftPath = "M20.7 3.3 9.34 14.66"
const settingsPath =
  "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"
const checkPath = "m16 9-5.5 5.5L8 12"
const spinnerPath = "M21 12a9 9 0 1 1-6.219-8.56"

interface DraftOverrides {
  readonly markCount?: number
  readonly sending?: boolean
  readonly capturing?: boolean
  readonly status?: SubmitFeedbackStatus
}

const draft = (overrides: DraftOverrides = {}): SubmitFeedbackDraft => {
  const base: SubmitFeedbackDraft = {
    markCount: overrides.markCount ?? 0,
    sending: overrides.sending ?? false,
    capturing: overrides.capturing ?? false
  }
  return overrides.status === undefined
    ? base
    : { ...base, status: overrides.status }
}

interface PropsOverrides {
  readonly draft?: SubmitFeedbackDraft
  readonly choicesError?: SubmitFeedbackChoiceError
  readonly settingsFailed?: boolean
  readonly labels?: SubmitFeedbackLabels
}

const props = (overrides: PropsOverrides = {}): SubmitFeedbackProps => {
  const base: SubmitFeedbackProps = {
    settingsFailed: overrides.settingsFailed ?? false,
    labels: overrides.labels ?? labelsHu
  }
  const withDraft =
    overrides.draft === undefined ? base : { ...base, draft: overrides.draft }
  return overrides.choicesError === undefined
    ? withDraft
    : { ...withDraft, choicesError: overrides.choicesError }
}

const missingAddress = (message: string) =>
  SubmitFeedbackChoiceError.MissingDeskAddress({ message })

const choiceFailure = (message: string) =>
  SubmitFeedbackChoiceError.Failure({ message })

const classTokens = (value: string | undefined) =>
  (value ?? "").split(/\s+/).filter((token) => token !== "")

const FeedbackHarness = Html.component({
  name: "SubmitFeedbackHarness",
  props: SubmitFeedbackProps,
  model: Schema.Struct({
    submitted: Schema.Number,
    openedSettings: Schema.Number
  }),
  message: SubmitFeedbackEvents,
  events: SubmitFeedbackEvents
}).make({
  init: () => ({ submitted: 0, openedSettings: 0 }),
  update: {
    RequestedSubmit: ($) =>
      $.evolve({ submitted: $.model.submitted + 1 }).emit(
        SubmitFeedbackEvents.RequestedSubmit()
      ),
    RequestedOpenSettings: ($) =>
      $.evolve({ openedSettings: $.model.openedSettings + 1 }).emit(
        SubmitFeedbackEvents.RequestedOpenSettings()
      )
  },
  view: (h, model) =>
    h.div(
      h.p
        .attr("data-role", "harness-status")
        .children(
          `${String(model.submitted)}:${String(model.openedSettings)}`
        ),
      SubmitFeedback(h, {
        props: h.props,
        onEmit: (event) => event
      })
    )
})

const harnessStatus = Locator.attr("data-role", "harness-status")

describe("SubmitFeedback", () => {
  it.effect("renders the disabled submit button with the original icon and reason and no API key field", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SubmitFeedback, props())
      const submit = HtmlLocator.role("button", { name: labelsHu.send })
      const reason = Locator.attr("id", "submit-reason")

      yield* play.expect(Locator.tag("footer")).toHaveAttribute(
        "class",
        "review-desk-submit-feedback"
      )
      yield* play.expect(Locator.className("review-desk-submit-feedback-alerts"))
        .toBeAbsent()
      yield* play.expect(Locator.attr("data-slot", "alert")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("alert")).toHaveCount(0)
      yield* play.expect(submit).toHaveAttributes({
        type: "button",
        "data-slot": "submit",
        "data-variant": "outline",
        class: "review-desk-button review-desk-submit-feedback-submit",
        "aria-describedby": "submit-reason"
      })
      yield* play.expect(submit).toBeDisabled()
      yield* play.expect(submit).toHaveAttribute("data-disabled")
      yield* play.expect(reason).toHaveAttributes({
        class: "review-desk-submit-feedback-reason"
      })
      yield* play.expect(reason).toHaveText(labelsHu.addMark)
      yield* play.expect(Locator.inside(submit, Locator.tag("svg")))
        .toHaveAttributes({
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.75",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
          "data-icon": "inline-start"
        })
      yield* play.expect(Locator.inside(submit, Locator.attr("d", sendPath)))
        .toExist()
      yield* play.expect(
        Locator.inside(submit, Locator.attr("d", sendShaftPath))
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "spinner")).toBeAbsent()
      yield* play.expect(Locator.attr("type", "password")).toBeAbsent()
      yield* play.expect(Locator.tag("input")).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("button")).toHaveCount(1)
      yield* play.expect(Locator.text("API-kulcs")).toBeAbsent()
      yield* play.expect(Locator.text("API key")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: labelsHu.settings }))
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the disable reason priority of pending, capturing, empty marks and missing address", () =>
    Effect.gen(function*() {
      const cases = [
        {
          name: "no draft",
          props: props(),
          reason: labelsHu.addMark,
          sending: false,
          variant: "outline"
        },
        {
          name: "empty marks with a missing address",
          props: props({
            draft: draft({ markCount: 0 }),
            choicesError: missingAddress(choicesMessageHu)
          }),
          reason: labelsHu.addMark,
          sending: false,
          variant: "outline"
        },
        {
          name: "sending with capturing, empty marks and a missing address",
          props: props({
            draft: draft({
              markCount: 0,
              sending: true,
              capturing: true
            }),
            choicesError: missingAddress(choicesMessageHu)
          }),
          reason: labelsHu.pending,
          sending: true,
          variant: "outline"
        },
        {
          name: "capturing with empty marks",
          props: props({
            draft: draft({ markCount: 0, capturing: true }),
            choicesError: missingAddress(choicesMessageHu)
          }),
          reason: labelsHu.capturing,
          sending: false,
          variant: "outline"
        },
        {
          name: "marks with a missing address",
          props: props({
            draft: draft({ markCount: 2 }),
            choicesError: missingAddress(choicesMessageHu)
          }),
          reason: labelsHu.addServer,
          sending: false,
          variant: "default"
        },
        {
          name: "marks with another choice error",
          props: props({
            draft: draft({ markCount: 2 }),
            choicesError: choiceFailure(choicesMessageHu)
          }),
          reason: undefined,
          sending: false,
          variant: "default"
        },
        {
          name: "marks without an error",
          props: props({ draft: draft({ markCount: 2 }) }),
          reason: undefined,
          sending: false,
          variant: "default"
        }
      ] as const

      for (const item of cases) {
        const scene = yield* HtmlScene.make(SubmitFeedback, item.props)
        const submit = HtmlLocator.role("button", {
          name: item.sending ? labelsHu.sending : labelsHu.send
        })
        scene.expect(submit).toHaveAttribute("data-variant", item.variant)
        if (item.reason === undefined) {
          scene
            .expect(submit)
            .toBeEnabled()
            .expect(submit)
            .toHaveAttribute("aria-describedby", false)
            .expect(Locator.attr("id", "submit-reason"))
            .toBeAbsent()
        } else {
          scene
            .expect(submit)
            .toBeDisabled()
            .expect(submit)
            .toHaveAttribute("aria-describedby", "submit-reason")
            .expect(Locator.attr("id", "submit-reason"))
            .toHaveText(item.reason)
        }
      }
    }))

  it.effect("shows the choice and submission errors with their alerts and icons", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        SubmitFeedback,
        props({
          draft: draft({
            markCount: 2,
            status: SubmitFeedbackStatus.Error({ message: submitMessageHu })
          }),
          choicesError: choiceFailure(choicesMessageHu)
        })
      )
      const choicesAlert = Locator.attr("data-choices-status", "error")
      const submitAlert = Locator.attr("data-submit-status", "error")
      const submit = HtmlLocator.role("button", { name: labelsHu.send })

      scene
        .expect(Locator.className("review-desk-submit-feedback-alerts"))
        .toExist()
        .expect(choicesAlert)
        .toHaveAttributes({
          role: "alert",
          "data-slot": "alert",
          "data-variant": "danger",
          class: "review-desk-alert review-desk-submit-feedback-choices-alert"
        })
        .expect(
          Locator.inside(
            choicesAlert,
            Locator.attr("data-slot", "alert-description")
          )
        )
        .toHaveText(choicesMessageHu)
        .expect(Locator.inside(choicesAlert, Locator.tag("svg")))
        .toHaveAttributes({
          "aria-hidden": "true",
          "stroke-width": "1.75"
        })
        .expect(Locator.inside(choicesAlert, Locator.tag("circle")))
        .toHaveAttributes({ cx: "12", cy: "12", r: "10" })
        .expect(Locator.inside(choicesAlert, Locator.attr("x2", "12.01")))
        .toExist()
        .expect(submitAlert)
        .toHaveAttributes({
          role: "alert",
          "data-slot": "alert",
          "data-variant": "destructive",
          class: "review-desk-alert"
        })
        .expect(
          Locator.inside(
            submitAlert,
            Locator.attr("data-slot", "alert-description")
          )
        )
        .toHaveText(submitMessageHu)
        .expect(Locator.inside(submitAlert, Locator.tag("svg")))
        .toHaveAttributes({
          "aria-hidden": "true",
          "stroke-width": "1.75"
        })
        .expect(HtmlLocator.role("alert"))
        .toHaveCount(2)
        .expect(submit)
        .toBeEnabled()
        .expect(submit)
        .toHaveAttribute("data-variant", "default")
        .expect(Locator.attr("data-slot", "field-error"))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: labelsHu.settings }))
        .toBeAbsent()
    }))

  it.effect("shows the missing address settings action, reports it and shows the failure text", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        FeedbackHarness,
        props({
          draft: draft({ markCount: 2 }),
          choicesError: missingAddress(choicesMessageHu)
        })
      )
      const choicesAlert = Locator.attr("data-choices-status", "error")
      const settings = Locator.className("review-desk-submit-feedback-settings")
      const settingsButton = HtmlLocator.role("button", {
        name: labelsHu.settings
      })
      const submit = HtmlLocator.role("button", { name: labelsHu.send })

      yield* play.expect(choicesAlert).toHaveAttributes({
        role: "alert",
        "data-variant": "danger"
      })
      yield* play.expect(
        Locator.inside(choicesAlert, Locator.attr("data-slot", "alert-description"))
      ).toHaveText(choicesMessageHu)
      yield* play.expect(settings).toExist()
      yield* play.expect(settingsButton).toHaveAttributes({
        type: "button",
        "data-slot": "button",
        "data-variant": "outline",
        class: "review-desk-button review-desk-submit-feedback-settings-button"
      })
      yield* play.expect(settingsButton).toBeEnabled()
      yield* play.expect(Locator.inside(settingsButton, Locator.tag("svg")))
        .toHaveAttributes({
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.75",
          "aria-hidden": "true",
          "data-icon": "inline-start"
        })
      yield* play.expect(
        Locator.inside(settingsButton, Locator.attr("d", settingsPath))
      ).toExist()
      yield* play.expect(
        Locator.inside(settingsButton, Locator.tag("circle"))
      ).toHaveAttributes({ cx: "12", cy: "12", r: "3" })
      yield* play.expect(Locator.text(labelsHu.settingsFailed)).toBeAbsent()
      yield* play.expect(submit).toBeDisabled()
      yield* play.expect(Locator.attr("id", "submit-reason")).toHaveText(
        labelsHu.addServer
      )

      yield* play.click(settingsButton)
      expect(play.root.emitted).toStrictEqual([
        SubmitFeedbackEvents.RequestedOpenSettings()
      ])
      yield* play.expect(harnessStatus).toHaveText("0:1")

      play.root.setProps(
        props({
          draft: draft({ markCount: 2 }),
          choicesError: missingAddress(choicesMessageHu),
          settingsFailed: true
        })
      )
      yield* play.expect(
        Locator.inside(settings, Locator.attr("data-slot", "alert-description"))
      ).toHaveText(labelsHu.settingsFailed)
      yield* play.expect(HtmlLocator.role("button")).toHaveCount(2)

      play.root.setProps(
        props({
          draft: draft({ markCount: 2 }),
          choicesError: choiceFailure(choicesMessageHu)
        })
      )
      yield* play.expect(settings).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsHu.settings })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsHu.send })
      ).toBeEnabled()
      yield* play.expect(Locator.attr("id", "submit-reason")).toBeAbsent()
      yield* play.expect(choicesAlert).toHaveText(choicesMessageHu)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the success alert as a status with its receipt link and check icon", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        SubmitFeedback,
        props({
          draft: draft({
            markCount: 2,
            status: SubmitFeedbackStatus.Success({ submissionsUrl })
          })
        })
      )
      const success = Locator.attr("data-submit-status", "success")
      const description = Locator.inside(
        success,
        Locator.attr("data-slot", "alert-description")
      )

      scene
        .expect(success)
        .toHaveAttributes({
          role: "status",
          "data-slot": "alert",
          "data-variant": "default",
          class: "review-desk-alert"
        })
        .expect(success)
        .toHaveText(labelsHu.sent + labelsHu.open)
        .expect(Locator.inside(success, Locator.attr("data-slot", "alert-title")))
        .toHaveText(labelsHu.sent)
        .expect(description)
        .toHaveText(labelsHu.open)
        .expect(Locator.inside(description, Locator.tag("a")))
        .toHaveAttributes({
          href: submissionsUrl,
          target: "_blank",
          rel: "noopener noreferrer"
        })
        .expect(Locator.inside(description, Locator.tag("a")))
        .toHaveText(labelsHu.open)
        .expect(Locator.inside(success, Locator.tag("svg")))
        .toHaveAttributes({
          "aria-hidden": "true",
          "stroke-width": "1.75"
        })
        .expect(Locator.inside(success, Locator.attr("d", checkPath)))
        .toExist()
        .expect(HtmlLocator.role("status"))
        .toHaveCount(1)
        .expect(HtmlLocator.role("alert"))
        .toHaveCount(0)
        .expect(HtmlLocator.role("button", { name: labelsHu.send }))
        .toBeEnabled()
        .expect(Locator.attr("id", "submit-reason"))
        .toBeAbsent()
    }))

  it.effect("shows the busy spinner with its loading name while sending", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SubmitFeedback,
        props({
          draft: draft({ markCount: 2, sending: true, capturing: true })
        })
      )
      const submit = HtmlLocator.role("button", { name: labelsHu.sending })
      const spinner = Locator.inside(
        submit,
        Locator.attr("data-slot", "spinner")
      )

      yield* play.expect(submit).toBeDisabled()
      yield* play.expect(submit).toHaveAttribute(
        "aria-describedby",
        "submit-reason"
      )
      yield* play.expect(Locator.attr("id", "submit-reason")).toHaveText(
        labelsHu.pending
      )
      yield* play.expect(spinner).toHaveAttributes({
        role: "status",
        "aria-label": labelsHu.loading,
        "aria-hidden": "true",
        "data-icon": "inline-start"
      })
      yield* play.expect(
        Locator.inside(submit, Locator.attr("d", spinnerPath))
      ).toExist()
      yield* play.expect(
        Locator.inside(submit, Locator.attr("d", sendPath))
      ).toBeAbsent()
      const spinnerAttrs = play.root.get(spinner).attrs
      if (spinnerAttrs === undefined) {
        return yield* Effect.die(
          new Error("SubmitFeedback: spinner must be an element")
        )
      }
      expect(classTokens(spinnerAttrs.class)).toEqual(
        expect.arrayContaining([
          "review-desk-spinner",
          "review-desk-submit-feedback-spinner"
        ])
      )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports submit and settings presses as separate typed events", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        FeedbackHarness,
        props({ draft: draft({ markCount: 2 }) })
      )

      yield* play.click(HtmlLocator.role("button", { name: labelsHu.send }))
      expect(play.root.emitted).toStrictEqual([
        SubmitFeedbackEvents.RequestedSubmit()
      ])
      yield* play.expect(harnessStatus).toHaveText("1:0")

      play.root.setProps(
        props({
          draft: draft({ markCount: 2 }),
          choicesError: missingAddress(choicesMessageHu)
        })
      )
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsHu.send })
      ).toBeDisabled()
      yield* play.click(
        HtmlLocator.role("button", { name: labelsHu.settings })
      )
      yield* play.click(
        HtmlLocator.role("button", { name: labelsHu.settings })
      )
      expect(play.root.emitted).toStrictEqual([
        SubmitFeedbackEvents.RequestedSubmit(),
        SubmitFeedbackEvents.RequestedOpenSettings(),
        SubmitFeedbackEvents.RequestedOpenSettings()
      ])
      yield* play.expect(harnessStatus).toHaveText("1:2")

      play.root.setProps(
        props({
          draft: draft({ markCount: 2 }),
          choicesError: choiceFailure(choicesMessageHu)
        })
      )
      yield* play.click(HtmlLocator.role("button", { name: labelsHu.send }))
      expect(play.root.emitted).toStrictEqual([
        SubmitFeedbackEvents.RequestedSubmit(),
        SubmitFeedbackEvents.RequestedOpenSettings(),
        SubmitFeedbackEvents.RequestedOpenSettings(),
        SubmitFeedbackEvents.RequestedSubmit()
      ])
      yield* play.expect(harnessStatus).toHaveText("2:2")

      play.root.setProps(props({ draft: draft({ markCount: 0 }) }))
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsHu.send })
      ).toBeDisabled()
      yield* play.expect(Locator.attr("id", "submit-reason")).toHaveText(
        labelsHu.addMark
      )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates every label and error message when the caller changes language", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        FeedbackHarness,
        props({
          draft: draft({
            markCount: 2,
            sending: true
          }),
          choicesError: missingAddress(choicesMessageHu),
          settingsFailed: true
        })
      )
      const choicesAlert = Locator.attr("data-choices-status", "error")
      const settings = Locator.className("review-desk-submit-feedback-settings")

      yield* play.expect(choicesAlert).toHaveText(
        choicesMessageHu + labelsHu.settings + labelsHu.settingsFailed
      )
      yield* play.expect(
        Locator.inside(settings, Locator.attr("data-slot", "alert-description"))
      ).toHaveText(labelsHu.settingsFailed)
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsHu.settings })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsHu.sending })
      ).toBeDisabled()
      yield* play.expect(Locator.attr("id", "submit-reason")).toHaveText(
        labelsHu.pending
      )
      yield* play.expect(Locator.attr("data-slot", "spinner")).toHaveAttribute(
        "aria-label",
        labelsHu.loading
      )

      play.root.setProps(
        props({
          draft: draft({
            markCount: 2,
            sending: true
          }),
          choicesError: missingAddress(choicesMessageEn),
          settingsFailed: true,
          labels: labelsEn
        })
      )
      yield* play.expect(choicesAlert).toHaveText(
        choicesMessageEn + labelsEn.settings + labelsEn.settingsFailed
      )
      yield* play.expect(
        Locator.inside(settings, Locator.attr("data-slot", "alert-description"))
      ).toHaveText(labelsEn.settingsFailed)
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsEn.settings })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsEn.sending })
      ).toBeDisabled()
      yield* play.expect(Locator.attr("id", "submit-reason")).toHaveText(
        labelsEn.pending
      )
      yield* play.expect(Locator.attr("data-slot", "spinner")).toHaveAttribute(
        "aria-label",
        labelsEn.loading
      )

      play.root.setProps(
        props({
          draft: draft({
            markCount: 2,
            status: SubmitFeedbackStatus.Success({ submissionsUrl })
          }),
          labels: labelsEn
        })
      )
      yield* play.expect(Locator.attr("data-submit-status", "success"))
        .toHaveText(labelsEn.sent + labelsEn.open)
      yield* play.expect(Locator.attr("data-choices-status", "error"))
        .toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: labelsEn.send })
      ).toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
