import { describe, expect, it } from "@effect/vitest"
import { Effect, Redacted } from "effect"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SignIn, SignInEvents } from "../src/sign-in.ts"
import type {
  SignInFailure,
  SignInLabels,
  SignInProps
} from "../src/sign-in.ts"

const hungarian: SignInLabels = {
  title: "Belépés a Review Deskbe",
  description: "A fiókodat az adminisztrátor hozza létre.",
  email: "E-mail-cím",
  password: "Jelszó",
  submit: "Belépés",
  failure: {
    connection:
      "A belépés sikertelen. Ellenőrizd az adatokat, vagy indítsd újra a kapcsolódást.",
    locked: "A belépés átmenetileg zárolva van.",
    invalid: "Hibás e-mail-cím vagy jelszó.",
    offline: "A szerver nem érhető el."
  }
}

const english: SignInLabels = {
  title: "Sign in to Review Desk",
  description: "Your administrator creates your account.",
  email: "Email address",
  password: "Password",
  submit: "Sign in",
  failure: {
    connection:
      "Couldn’t sign in. Check your details or restart the connection.",
    locked: "Sign-in is temporarily locked.",
    invalid: "Incorrect email address or password.",
    offline: "The server is unavailable."
  }
}

interface SignInOverrides {
  readonly labels?: SignInLabels
  readonly pending?: boolean
  readonly failure?: SignInFailure
}

const props = (overrides: SignInOverrides = {}): SignInProps => ({
  labels: overrides.labels ?? hungarian,
  pending: overrides.pending ?? false,
  ...(overrides.failure === undefined ? {} : { failure: overrides.failure })
})

const expectRequestAt = (
  emitted: ReadonlyArray<SignInEvents>,
  index: number,
  email: string,
  password: string
) => {
  const event = emitted[index]
  if (event === undefined) {
    throw new Error("SignIn: expected a RequestedSignIn event")
  }
  expect(event._tag).toBe("RequestedSignIn")
  expect(event.email).toBe(email)
  expect(Redacted.isRedacted(event.password)).toBe(true)
  expect(JSON.stringify(event.password)).toBe(JSON.stringify("<redacted>"))
  expect(Redacted.value(event.password)).toBe(password)
}

describe("SignIn", () => {
  it.effect("renders the sign-in form with linked fields and the submit button", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SignIn, props())
      const email = Locator.attr("id", "email")
      const password = Locator.attr("id", "password")
      const submit = HtmlLocator.role("button", { name: hungarian.submit })

      scene
        .expect(Locator.tag("main")).toHaveAttribute(
          "class",
          "review-desk-sign-in"
        )
        .expect(Locator.tag("form")).toHaveAttributes({
          class: "review-desk-sign-in-form",
          novalidate: false
        })
        .expect(Locator.attr("data-slot", "card")).toHaveAttributes({
          class: "review-desk-card",
          "data-size": "default"
        })
        .expect(Locator.attr("data-slot", "card-title")).toHaveText(
          hungarian.title
        )
        .expect(Locator.attr("data-slot", "card-description")).toHaveText(
          hungarian.description
        )
        .expect(Locator.attr("data-slot", "field-group")).toExist()
        .expect(Locator.attr("data-slot", "field")).toHaveCount(2)
        .expect(Locator.attr("data-slot", "field-label")).toHaveCount(2)
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "field"),
            Locator.tag("label")
          )
        ).toHaveCount(2)
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "field-group"),
            Locator.tag("input")
          )
        ).toHaveCount(2)
        .expect(Locator.attr("for", "email")).toHaveText(hungarian.email)
        .expect(Locator.attr("for", "password")).toHaveText(hungarian.password)
        .expect(email).toHaveAttributes({
          id: "email",
          name: "email",
          type: "email",
          required: "",
          autocomplete: "username",
          class: "review-desk-input",
          "data-slot": "input"
        })
        .expect(email).toHaveAccessibleName(hungarian.email)
        .expect(email).toHaveValue("")
        .expect(email).toBeEnabled()
        .expect(password).toHaveAttributes({
          id: "password",
          name: "password",
          type: "password",
          required: "",
          autocomplete: "current-password",
          class: "review-desk-input",
          "data-slot": "input"
        })
        .expect(password).toHaveAccessibleName(hungarian.password)
        .expect(password).toHaveValue("")
        .expect(password).toBeEnabled()
        .expect(HtmlLocator.role("alert")).toBeAbsent()
        .expect(submit).toHaveAttributes({
          type: "submit",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button review-desk-sign-in-submit"
        })
        .expect(submit).toHaveAccessibleName(hungarian.submit)
        .expect(submit).toBeEnabled()
    }))

  it.effect("emits a typed sign-in request only when both fields are filled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SignIn, props())
      const form = Locator.tag("form")
      const email = Locator.attr("id", "email")
      const password = Locator.attr("id", "password")
      const submit = HtmlLocator.role("button", { name: hungarian.submit })
      const emailValue = "ada@example.test"
      const passwordValue = "secret pass"

      yield* play.submit(form)
      expect(play.root.emitted).toStrictEqual([])

      yield* play.type(email, emailValue)
      yield* play.expect(email).toHaveValue(emailValue)
      expect(play.root.emitted).toStrictEqual([])

      yield* play.submit(form)
      expect(play.root.emitted).toStrictEqual([])

      yield* play.type(password, passwordValue)
      yield* play.expect(password).toHaveValue(passwordValue)
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(submit)
      expect(play.root.emitted).toHaveLength(1)
      expectRequestAt(play.root.emitted, 0, emailValue, passwordValue)

      yield* play.submit(form)
      expect(play.root.emitted).toHaveLength(2)
      expectRequestAt(play.root.emitted, 1, emailValue, passwordValue)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reads the submitted form fields even when no input event reached the model", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SignIn, props())
      const form = Locator.tag("form")
      const email = Locator.attr("id", "email")
      const password = Locator.attr("id", "password")
      const emailValue = "ada@example.test"
      const passwordValue = "secret pass"

      yield* play.fire(form, "submit", {
        fields: { email: emailValue, password: passwordValue },
        entries: [
          ["email", emailValue],
          ["password", passwordValue]
        ]
      })

      expect(play.root.emitted).toHaveLength(1)
      expectRequestAt(play.root.emitted, 0, emailValue, passwordValue)
      yield* play.expect(email).toHaveValue(emailValue)
      yield* play.expect(password).toHaveValue(passwordValue)
      const updates = play.root.log().flatMap((entry) =>
        entry._tag === "Update" ? [entry] : []
      )
      expect(updates.length).toBeGreaterThan(0)
      for (const entry of updates) {
        expect(JSON.stringify(entry.message)).not.toContain(passwordValue)
        expect(JSON.stringify(entry.model)).not.toContain(passwordValue)
      }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables submit and ignores submissions while pending, keeping the typed values", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SignIn, props())
      const form = Locator.tag("form")
      const email = Locator.attr("id", "email")
      const password = Locator.attr("id", "password")
      const submit = HtmlLocator.role("button", { name: hungarian.submit })
      const emailValue = "ada@example.test"
      const passwordValue = "secret pass"

      yield* play.type(email, emailValue)
      yield* play.type(password, passwordValue)
      play.root.setProps(props({ pending: true, failure: "offline" }))

      yield* play.expect(submit).toBeDisabled()
      yield* play.expect(submit).toHaveAttribute("data-disabled")
      yield* play.expect(email).toBeEnabled()
      yield* play.expect(password).toBeEnabled()
      yield* play.expect(email).toHaveAttribute("data-disabled", false)
      yield* play.expect(password).toHaveAttribute("data-disabled", false)
      yield* play.expect(email).toHaveValue(emailValue)
      yield* play.expect(password).toHaveValue(passwordValue)
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(
        hungarian.failure.offline
      )

      yield* play.submit(form)
      expect(play.root.emitted).toStrictEqual([])

      yield* play.type(password, "next secret")
      yield* play.expect(password).toHaveValue("next secret")
      yield* play.submit(form)
      expect(play.root.emitted).toStrictEqual([])

      play.root.setProps(props({ pending: false, failure: "offline" }))
      yield* play.expect(submit).toBeEnabled()
      yield* play.click(submit)
      expect(play.root.emitted).toHaveLength(1)
      expectRequestAt(play.root.emitted, 0, emailValue, "next secret")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows each translated failure alert and keeps the form retryable", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SignIn, props())
      const email = Locator.attr("id", "email")
      const password = Locator.attr("id", "password")
      const submit = HtmlLocator.role("button", { name: hungarian.submit })
      const emailValue = "ada@example.test"
      const passwordValue = "secret pass"

      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()
      yield* play.type(email, emailValue)
      yield* play.type(password, passwordValue)

      const hungarianFailures: ReadonlyArray<
        readonly [SignInFailure, string]
      > = [
        ["connection", hungarian.failure.connection],
        ["locked", hungarian.failure.locked],
        ["invalid", hungarian.failure.invalid],
        ["offline", hungarian.failure.offline]
      ]
      for (const [failure, message] of hungarianFailures) {
        play.root.setProps(props({ failure }))
        yield* play.expect(HtmlLocator.role("alert")).toHaveText(message)
        yield* play
          .expect(Locator.className("review-desk-sign-in-failure"))
          .toHaveAttribute("role", "alert")
        yield* play.expect(email).toHaveValue(emailValue)
        yield* play.expect(password).toHaveValue(passwordValue)
        yield* play.expect(submit).toBeEnabled()
      }

      play.root.setProps(props({ failure: "invalid", labels: english }))
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(
        english.failure.invalid
      )
      yield* play.expect(email).toHaveValue(emailValue)
      yield* play.expect(password).toHaveValue(passwordValue)
      yield* play.expect(Locator.attr("for", "email")).toHaveText(english.email)
      yield* play.expect(Locator.attr("id", "email")).toHaveAccessibleName(
        english.email
      )
      const submitEnglish = HtmlLocator.role("button", {
        name: english.submit
      })
      yield* play.expect(submitEnglish).toExist()
      yield* play.click(submitEnglish)
      expect(play.root.emitted).toHaveLength(1)
      expectRequestAt(play.root.emitted, 0, emailValue, passwordValue)

      play.root.setProps(props())
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the typed sign-in event with a redacted password", () =>
    Effect.sync(() => {
      const event = SignInEvents.RequestedSignIn({
        email: "ada@example.test",
        password: Redacted.make("secret")
      })
      expect(event._tag).toBe("RequestedSignIn")
      expect(Redacted.isRedacted(event.password)).toBe(true)
      expect(Redacted.value(event.password)).toBe("secret")
    }))
})
