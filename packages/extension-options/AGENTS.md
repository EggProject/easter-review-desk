# @easter-review-desk/extension-options

The connection settings page of the Chrome extension. It keeps the address
field, the card, the logo, the save feedback and the error focus of the
previous options page, and places the Desk sign-in button or the connected
account where the API key field stood. The page holds no Chrome API, no
storage, no OAuth flow and no copy: the parent supplies every text, the
address, the connection state, the logo images, the saving state and the
translated errors, and answers the page's events with new props.

## Files

- `src/options.ts`: the `Options` page component and the package's public
  entry.
- `src/settings.ts`: the schemas and types of the props, model, events and
  messages, with the `optionsLabels` re-export.
- `src/labels.ts`: the translation mapping from the extension translator to
  `OptionsLabels`.
- `src/icons.ts`: the save icon drawn on the page.
- `src/options.css`: the page styles.

## Public entry

`@easter-review-desk/extension-options/options` exports:

- `Options`, an `Html.component` with `OptionsProps` and `OptionsEvents`.
- `OptionsProps`: the schema and type of the props:
  - `address`: the address shown in the address field.
  - `connection`: an `OptionsConnection`, one of `Disconnected`, `SigningIn`
    or `Connected` with the connected `account`.
  - `labels`: the translated `OptionsLabels`: `heading`, `description`,
    `address`, `example` (the address placeholder), `signIn`, `signingIn`,
    `signOut`, `signedInAs` (the prefix before the account), `save`, `saving`
    and `saved`.
  - `images`: the three logo addresses `logo`, `inverseLogo` and `mark`, the
    same shape as `LogoImages` of `@easter-review-desk/ui-review-desk-logo`.
  - `saving`: whether the parent is saving the address.
  - `savedAddress`: the exact address of the last successful save, or `null`.
  - `errors`: omit each field without an error. For `address`, pass the
    translated `message` and increment `attempt` on each rejection of the
    same input. A language change keeps the same attempt. Both `storage`
    and `signIn` take a translated message.
- `OptionsConnection`, `OptionsErrors`, `OptionsImages`, `OptionsLabels` and
  `OptionsProps` as value and type exports.
- `optionsLabels`, the mapping from the extension translator to the labels,
  re-exported from `src/labels.ts` and `src/settings.ts`.
- `OptionsEvents`: the typed intents the page emits:
  - `RequestedAddressChange` with `address` on every edit of the address
    field.
  - `RequestedSave` with `address` when the form is submitted, including a
    press on the save button.
  - `RequestedSignIn` with `address` when the sign-in button is pressed while
    disconnected, including after a failed attempt.
  - `RequestedSignOut` when the sign-out button is pressed on a connected
    account.

The package has one public TypeScript entry and renders no API key or password
field. It keeps no connection and never starts the sign-in flow itself.

## Behaviour

- The address field stays controlled by `address`. It is readonly while
  `saving`; edits and programmatic submissions during a save emit nothing.
- Pressing save submits the form, marks the hidden saved feedback as stale and
  emits `RequestedSave`. The save button is disabled and shows the spinner
  with the `saving` label while `saving` is true.
- The page shows success when `savedAddress` matches the current address,
  saving is complete and both address and storage errors are absent. An address error
  keeps the feedback hidden and moves focus to the address field. A storage
  error shows the destructive alert without moving focus.
- The address field is marked invalid, described by its error and focused when
  an address error appears while no save is running. The focus is issued as an
  `HtmlCommand.Focus` after the render commits.
- Editing the address or submitting the form clears the saved feedback.
- The sign-in button is a `type="button"` control inside the form, so pressing
  it emits only `RequestedSignIn` and never submits the form. Saving and
  sign-in are independent: the sign-in button stays usable while a save is
  running, and the save button stays usable while signing in.
- While `SigningIn`, the single sign-in button stays focusable while disabled:
  it has `aria-disabled="true"` and `data-disabled` instead of the native
  `disabled` attribute and keeps its place in the tab order. It shows the
  spinner with the `signingIn` label and hides a previous sign-in error.
- A keyboard user keeps their place across connection changes. When the
  previous connection's button held focus, a change to `SigningIn` focuses the
  busy sign-in button, a change to `Connected` focuses the sign-out button
  and a change to `Disconnected` focuses the sign-in button, including after
  a failed attempt. A delayed or external connection change never takes focus
  from the address field, the save button or another control, and an address
  error keeps its focus on the address field.
- While `Disconnected` with an error, the destructive alert shows the
  translated `errors.signIn` reason and the same sign-in button retries.
- While `Connected`, the page shows the `signedInAs` label with the account
  and a sign-out button, and hides the sign-in button and any sign-in error.

The page uses the shared controls from `@easter-review-desk/ui-card`,
`@easter-review-desk/ui-field`, `@easter-review-desk/ui-input`,
`@easter-review-desk/ui-button`, `@easter-review-desk/ui-alert`,
`@easter-review-desk/ui-spinner` and
`@easter-review-desk/ui-review-desk-logo`. It keeps their data slots and
variant names and adds its own `.review-desk-options*` classes.

## Usage

```ts
BrowserHost.mount(
  Options,
  {
    address,
    connection,
    labels,
    images,
    saving,
    savedAddress,
    errors
  },
  container,
  {
    onEmit: (event) => {
      switch (event._tag) {
        case "RequestedAddressChange":
          setAddress(event.address)
          break
        case "RequestedSave":
          void saveAddress(event.address)
          break
        case "RequestedSignIn":
          void signIn(event.address)
          break
        case "RequestedSignOut":
          void signOut()
          break
      }
    }
  }
)
```

The parent owns the address storage, the save operation, the sign-in and
sign-out flow and the mapping from its failures to the translated
`errors.address.message`, `errors.storage` and `errors.signIn` messages. When the
address is saved, the parent supplies `savedAddress` with the result, even if
the operation completes before the next render. Clear it on edit or failure. When a failure is shown, the parent keeps its
failure data so a language change can translate it again.

## Styles

`@easter-review-desk/extension-options/options.css` holds the page styles.
The integrator loads the shared package stylesheets, then this stylesheet,
after the active theme; no TypeScript file imports CSS. Selectors are limited
to this package's `.review-desk-options*` classes, their descendants and their
own attributes. They keep the original page padding and maximum width, the
title row with the logo mark, the address label and field height, the save
button height, the success feedback colour and the footer layout, and add the
connection row, account text and feedback icon. Every colour, radius and font
comes from the active theme's variables; there are no literal colours and no
global selectors.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlScene`, `HtmlPlay`, `HtmlLocator` and `TestHost` on the real component.
They cover the card, logo, labels, address field and control attributes in
Hungarian and English; the absence of the API key field and password input;
typed address, save, sign-in and sign-out events; the saving and saved states;
the address and storage errors; focus on an address error after a save and
outside a save; the three connection states, the failure reason and retry; the
focusable disabled sign-in button; focus handover through sign-in, a failed
attempt and sign-out; keeping focus on the address field and the save button
across delayed and external connection changes; the `optionsLabels`
re-exports; and the independence of saving and sign-in. Run the focused test
from this package with `mise exec -- bun run test`.
