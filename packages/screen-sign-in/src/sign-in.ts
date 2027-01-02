import { Equal, Redacted, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@easter-review-desk/ui-card/card"
import {
  Field,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import { Input } from "@easter-review-desk/ui-input/input"

const CLASSES = {
  screen: "review-desk-sign-in",
  form: "review-desk-sign-in-form",
  failure: "review-desk-sign-in-failure",
  submit: "review-desk-sign-in-submit"
} as const

const BUTTON_SLOT = "button" as const

const EMAIL_FIELD = "email"
const PASSWORD_FIELD = "password"
const USERNAME_AUTOCOMPLETE = "username"
const PASSWORD_AUTOCOMPLETE = "current-password"

const EMPTY_PASSWORD = Redacted.make("")

export const SignInFailureLabels = Schema.Struct({
  connection: Schema.NonEmptyString,
  locked: Schema.NonEmptyString,
  invalid: Schema.NonEmptyString,
  offline: Schema.NonEmptyString
})
export type SignInFailureLabels = typeof SignInFailureLabels.Type

/**
 * The localized texts of the sign-in screen. The caller supplies every
 * translation; the package carries no copy.
 */
export const SignInLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  email: Schema.NonEmptyString,
  password: Schema.NonEmptyString,
  submit: Schema.NonEmptyString,
  failure: SignInFailureLabels
})
export type SignInLabels = typeof SignInLabels.Type

/**
 * The failure reasons the caller may show on the sign-in screen. The caller
 * maps its own sign-in result to one of these reasons and supplies the
 * translated message in `SignInLabels.failure`.
 */
export const SignInFailure = Schema.Literals([
  "connection",
  "locked",
  "invalid",
  "offline"
])
export type SignInFailure = typeof SignInFailure.Type

/**
 * The props of the sign-in screen: the localized `labels`, whether a sign-in
 * request is `pending`, and the optional failure reason whose translated
 * message shows as an alert.
 */
export const SignInProps = Schema.Struct({
  labels: SignInLabels,
  pending: Schema.optional(Schema.Boolean),
  failure: Schema.optional(SignInFailure)
})
export type SignInProps = typeof SignInProps.Type

const Secret = Schema.Redacted(Schema.String)

/**
 * The sign-in request the screen reports to its parent. `email` is the typed
 * address and `password` is the typed password wrapped in a `Redacted`. The
 * component performs no authentication, no network request and no navigation.
 */
export const SignInEvents = UiSchema.TaggedEnum({
  RequestedSignIn: { email: Schema.String, password: Secret }
})
export type SignInEvents = typeof SignInEvents.Type

const SignInMessage = UiSchema.TaggedEnum({
  ChangedEmail: { email: Schema.String },
  ChangedPassword: { password: Secret },
  SubmittedForm: { email: Schema.String, password: Secret }
})

const SignInModel = Schema.Struct({
  email: Schema.String,
  password: Secret
})

/**
 * The sign-in screen shared by the review clients: it shows the localized
 * title, description and failure alert, the email and password fields in the
 * shared field group and the submit button. The component keeps the typed
 * email and password in its model, with the password wrapped in `Redacted`
 * everywhere except the input value. Submitting emits `RequestedSignIn` only
 * when both fields are filled and no request is pending. The caller owns the
 * authentication request, the pending and failure state and the navigation
 * after a successful sign-in.
 */
export const SignIn = Html.component({
  name: "SignIn",
  props: SignInProps,
  model: SignInModel,
  message: SignInMessage,
  events: SignInEvents
}).make({
  init: () => ({ email: "", password: EMPTY_PASSWORD }),
  update: {
    ChangedEmail: ($, { email }) => $.evolve({ email }),
    ChangedPassword: ($, { password }) => $.evolve({ password }),
    SubmittedForm: ($, { email, password }) => {
      if ($.props.pending === true) return $.model
      if (email === "" || Equal.equals(password, EMPTY_PASSWORD)) {
        return $.model
      }
      return $.evolve({ email, password }).emit(
        SignInEvents.RequestedSignIn({ email, password })
      )
    }
  },
  view: (h, model) => {
    const { labels } = h.props
    const pending = h.props.pending === true
    const failure = h.props.failure
    const failureMessage = failure === undefined
      ? undefined
      : labels.failure[failure]

    return h.main.class(CLASSES.screen).children(
      h.form
        .class(CLASSES.form)
        .on("submit", ({ fields }) =>
          SignInMessage.SubmittedForm({
            email: fields[EMAIL_FIELD] ?? "",
            password: Redacted.make(fields[PASSWORD_FIELD] ?? "")
          }))
        .children(
          Card(h).children(
            CardHeader(h).children(
              CardTitle(h).children(labels.title),
              CardDescription(h).children(labels.description)
            ),
            CardContent(h).children(
              FieldGroup(h).children(
                Field(h).children(
                  FieldLabel(h, { htmlFor: EMAIL_FIELD }).children(
                    labels.email
                  ),
                  Input(h, {
                    props: { value: model.email },
                    onUpdate: ({ value }) =>
                      SignInMessage.ChangedEmail({ email: value })
                  })
                    .attr("required", "")
                    .attr("type", EMAIL_FIELD)
                    .attr("autocomplete", USERNAME_AUTOCOMPLETE)
                    .attr("name", EMAIL_FIELD)
                    .attr("id", EMAIL_FIELD)
                ),
                Field(h).children(
                  FieldLabel(h, { htmlFor: PASSWORD_FIELD }).children(
                    labels.password
                  ),
                  Input(h, {
                    props: { value: Redacted.value(model.password) },
                    onUpdate: ({ value }) =>
                      SignInMessage.ChangedPassword({
                        password: Redacted.make(value)
                      })
                  })
                    .attr("required", "")
                    .attr("type", PASSWORD_FIELD)
                    .attr("autocomplete", PASSWORD_AUTOCOMPLETE)
                    .attr("name", PASSWORD_FIELD)
                    .attr("id", PASSWORD_FIELD)
                ),
                failureMessage === undefined
                  ? undefined
                  : h.p
                      .class(CLASSES.failure)
                      .attr("role", "alert")
                      .children(failureMessage)
              )
            ),
            CardFooter(h).children(
              Button(h, {
                props: { type: "submit", disabled: pending }
              })
                .attr("data-slot", BUTTON_SLOT)
                .class(CLASSES.submit)
                .children(labels.submit)
            )
          )
        )
    )
  }
})
