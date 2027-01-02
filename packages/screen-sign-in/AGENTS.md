# @easter-review-desk/screen-sign-in

The sign-in screen shared by the review clients: it collects the email address
and password and reports the sign-in request to its parent. It replaces the
sign-in view of the web application over the shared
`@easter-review-desk/ui-card`, `@easter-review-desk/ui-field`,
`@easter-review-desk/ui-input` and `@easter-review-desk/ui-button` packages.
The package carries no copy, no translation, no authentication, no network
access, no navigation, no stored credential, no browser location, no Chrome
dependency, no runtime and no React. The caller supplies every localized text,
owns the sign-in request, the pending and failure state and the navigation after
a successful sign-in.

## Files

- `src/sign-in.ts` is the public entry: the label, failure, props and event
  schemas, the `SignIn` component and its types.
- `src/sign-in.css` holds the scoped styles.
- `test/sign-in.test.ts` mounts the real component with `HtmlScene` and
  `HtmlPlay` and checks its markup, controlled fields, events, pending and
  failure states and translated updates.

## Public entry

`@easter-review-desk/screen-sign-in/sign-in` exports:

- `SignInFailure`: the union `"connection"`, `"locked"`, `"invalid"` and
  `"offline"`.
- `SignInFailureLabels`: the localized messages `connection`, `locked`,
  `invalid` and `offline`.
- `SignInLabels`: `title`, `description`, `email`, `password`, `submit` and the
  nested `failure` messages.
- `SignInProps`: `labels`, optional `pending` (default false) and optional
  `failure`. Omit `failure` when no failure alert is shown.
- `SignInEvents`, a tagged enum with `RequestedSignIn({ email, password })`.
  The password is a `Schema.Redacted(Schema.String)` in the event.
- `SignIn`, a schema-backed component. Its model holds the typed `email` and
  the `password` wrapped in `Redacted`. The view renders a `main` with the form:
  the shared card shows the localized title and description, a field group with
  the email and password fields and the failure alert, and the shared default
  submit button.

The email input keeps `id="email"`, `name="email"`, `type="email"`,
`required` and `autocomplete="username"`; the password input keeps
`id="password"`, `name="password"`, `type="password"`, `required` and
`autocomplete="current-password"`. Each label is linked to its input by `for`
and `id`. The browser keeps its native validation of the required and email
fields; the component does not add `novalidate`.

Editing either field updates the model and emits nothing. Submitting the form
emits `RequestedSignIn` only when both fields are nonempty and `pending` is not
true; an empty field or a submission while pending emits nothing. The submit
button is disabled while `pending` is true, while the inputs stay editable.
The typed email and password remain in the model across pending, failure and
label changes. The password is unwrapped only to fill the input value; the
model, messages and event keep it wrapped in `Redacted`. The failure alert is a
`role="alert"` paragraph showing the message from `labels.failure` for the
current `failure` value.

The parent handles `RequestedSignIn`, performs the sign-in request, stores the
pending state and the failure reason, translates the failure message, and
navigates or reloads after a successful sign-in. The component performs no
request, no navigation and no credential storage.

The rendered parts keep the original `data-slot` values: `card`, `card-header`,
`card-title`, `card-description`, `card-content`, `card-footer`, `field-group`,
`field`, `field-label`, `input` and `button`. The package adds the classes
`review-desk-sign-in`, `review-desk-sign-in-form`,
`review-desk-sign-in-failure` and `review-desk-sign-in-submit`.

## Styles

`@easter-review-desk/screen-sign-in/sign-in.css` holds the scoped styles. The
integrator loads the active theme, the shared card, button, field, input and
label stylesheets and then this stylesheet; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-sign-in-*` classes.
The rules reproduce the full-height centered layout with 1rem padding, the
24rem form width, the reset alert paragraph margin and the full width submit
button. No literal color and no global selector is added.

## Usage

```ts
SignIn(h, {
  props: {
    labels: {
      title: translate("signIn.title"),
      description: translate("signIn.description"),
      email: translate("signIn.email"),
      password: translate("signIn.password"),
      submit: translate("signIn.submit"),
      failure: {
        connection: translate("signIn.connection"),
        locked: translate("signIn.locked"),
        invalid: translate("signIn.invalid"),
        offline: translate("signIn.offline")
      }
    },
    pending,
    ...(failure === undefined ? {} : { failure })
  },
  onEmit: {
    RequestedSignIn: ({ email, password }) =>
      Message.RequestedSignIn({ email, password })
  }
})
```

Keep the failure reason in the parent and map it to the translated message on
every render, so a language change translates the alert again.

## Checks

Follow the [project rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real
component. They cover the form and card structure, linked labels and accessible
names, the native input attributes, empty and complete submissions, the
redacted password in the typed event, the pending lock with editable fields and
retained values, all four translated failure alerts, retry after failure and
translated label updates. Run the focused test from this package with
`mise exec -- bun run test`.
